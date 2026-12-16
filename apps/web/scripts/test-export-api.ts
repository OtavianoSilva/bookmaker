import "./load-test-env";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { prisma } from "../src/lib/prisma";
import { CURRENT_USER_EMAIL } from "../src/server/books/access";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.replace(/^\//, "").endsWith("_test")) {
  throw new Error("Os testes da API de exportação exigem DATABASE_URL terminada em _test.");
}
const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ownerBookId = `export-api-${randomUUID()}`;
const otherEmail = `export-api-other-${randomUUID()}@test.local`;
const nextCli = path.join(appDirectory, "node_modules", "next", "dist", "bin", "next");
let storage = "";
let baseUrl = "";
let server: ReturnType<typeof spawn> | undefined;
let serverOutput = "";

type Job = { id: string; status: string; errorMessage: string | null; downloadUrl: string | null };
async function jsonRequest<T>(url: string, method = "GET", body?: unknown) {
  const response = await fetch(`${baseUrl}${url}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  return { response, data: await response.json().catch(() => null) as T | null };
}
async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server?.exitCode !== null) throw new Error(`Next encerrou antes de iniciar.\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/books`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch { /* aguarda o servidor de teste subir */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Next não iniciou no prazo.\n${serverOutput}`);
}
async function makeJob(bookId: string, status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED", options: Record<string, unknown> = {}) {
  return prisma.exportJob.create({ data: {
    id: randomUUID(), bookId, status, themeId: "classic-novel", trimSize: "A5", ...options,
  } as never });
}
async function readStatus(bookId: string, jobId: string) {
  const result = await jsonRequest<Job>(`/api/books/${bookId}/exports/${jobId}`);
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  return result.data!;
}

async function main() {
  storage = await mkdtemp(path.join(os.tmpdir(), "bookmaker-export-api-test-"));
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  baseUrl = `http://127.0.0.1:${port}`;
  const serverEnvironment: NodeJS.ProcessEnv = { ...process.env, BOOKMAKER_EXPORT_STORAGE_DIR: storage };
  delete serverEnvironment.NODE_OPTIONS;
  server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: appDirectory, env: serverEnvironment, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  server.stdout?.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-4000); });
  server.stderr?.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-4000); });

  const user = await prisma.user.findUnique({ where: { email: CURRENT_USER_EMAIL }, select: { id: true } });
  if (!user) throw new Error("Usuária local de teste ausente.");
  const other = await prisma.user.create({ data: { email: otherEmail, displayName: "Outra pessoa" } });
  await prisma.book.create({ data: {
    id: ownerBookId, ownerId: user.id, title: "CON", author: "Autora",
    sections: { create: [{ type: "CHAPTER", title: "Capítulo do teste", position: 0,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "PDF gerado pela API de exportação." }] }] } }] },
  } });
  const otherBook = await prisma.book.create({ data: { ownerId: other.id, title: "Livro privado", author: "Outra" } });
  await waitForServer();

  assert.equal((await jsonRequest(`/api/books/livro-inexistente/exports`, "POST")).response.status, 404);
  assert.equal((await jsonRequest(`/api/books/${otherBook.id}/exports`, "POST")).response.status, 404);

  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: "export-api-test-blocker" } });
  const queued = await makeJob(ownerBookId, "QUEUED");
  const running = await makeJob(ownerBookId, "RUNNING", { startedAt: new Date() });
  const failed = await makeJob(ownerBookId, "FAILED", {
    finishedAt: new Date(), errorCode: "VIVLIOSTYLE_FAILED", errorMessage: "O motor de publicação não conseguiu gerar o PDF.",
    errorLog: "stderr que não deve ser exposto ao cliente",
  });
  const otherJob = await makeJob(otherBook.id, "SUCCEEDED", { outputKey: "pdf/outro-usuario.pdf", outputSize: 9 });
  const successKey = `pdf/${randomUUID()}.pdf`;
  const pdfBytes = Buffer.from("%PDF-1.7\nPDF de integração\n%%EOF\n", "utf8");
  const success = await makeJob(ownerBookId, "SUCCEEDED", { outputKey: successKey, outputSize: pdfBytes.length, finishedAt: new Date() });
  const missing = await makeJob(ownerBookId, "SUCCEEDED", { outputKey: `pdf/${randomUUID()}.pdf`, outputSize: 30, finishedAt: new Date() });
  const traversal = await makeJob(ownerBookId, "SUCCEEDED", { outputKey: "../outside.pdf", outputSize: 9, finishedAt: new Date() });
  const corrupt = await makeJob(ownerBookId, "SUCCEEDED", { outputKey: `pdf/${randomUUID()}.pdf`, outputSize: 8, finishedAt: new Date() });
  await mkdir(path.join(storage, "pdf"), { recursive: true });
  await writeFile(path.join(storage, ...successKey.split("/")), pdfBytes);
  await writeFile(path.join(storage, ...corrupt.outputKey!.split("/")), "not-a-pdf");

  assert.equal((await readStatus(ownerBookId, queued.id)).status, "QUEUED");
  assert.equal((await readStatus(ownerBookId, running.id)).status, "RUNNING");
  const failedStatus = await readStatus(ownerBookId, failed.id);
  assert.equal(failedStatus.status, "FAILED");
  const failedResponse = await jsonRequest<Record<string, unknown>>(`/api/books/${ownerBookId}/exports/${failed.id}`);
  assert.equal(JSON.stringify(failedResponse.data).includes("stderr que não deve ser exposto"), false);
  const successStatus = await readStatus(ownerBookId, success.id);
  assert.equal(successStatus.status, "SUCCEEDED");
  assert.ok(successStatus.downloadUrl);

  const history = await jsonRequest<Array<Record<string, unknown>>>(`/api/books/${ownerBookId}/exports?page=1&pageSize=50`);
  assert.equal(history.response.status, 200);
  assert.ok(history.data?.some((item) => item.id === queued.id));
  assert.ok(history.data?.some((item) => item.id === running.id));
  assert.ok(history.data?.some((item) => item.id === failed.id));
  assert.equal(history.data?.some((item) => item.id === otherJob.id), false);
  assert.ok(history.data?.every((item) => !("outputKey" in item) && !("errorLog" in item)));

  assert.equal((await jsonRequest(`/api/books/${ownerBookId}/exports/${otherJob.id}`)).response.status, 404);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${otherJob.id}/download`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${queued.id}/download`)).status, 409);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${running.id}/download`)).status, 409);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${failed.id}/download`)).status, 409);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${missing.id}/download`)).status, 410);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${traversal.id}/download`)).status, 422);
  assert.equal((await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${corrupt.id}/download`)).status, 422);

  const fakeDownload = await fetch(`${baseUrl}/api/books/${ownerBookId}/exports/${success.id}/download`);
  assert.equal(fakeDownload.status, 200);
  assert.equal(fakeDownload.headers.get("Content-Type"), "application/pdf");
  assert.equal(fakeDownload.headers.get("Content-Disposition"), "attachment; filename=\"livro.pdf\"; filename*=UTF-8''livro.pdf");
  assert.equal(fakeDownload.headers.get("Cache-Control"), "private, no-store");
  assert.equal(Buffer.from(await fakeDownload.arrayBuffer()).subarray(0, 5).toString("ascii"), "%PDF-");

  await prisma.exportJob.deleteMany({ where: { id: { in: [queued.id, running.id, failed.id, otherJob.id, success.id, missing.id, traversal.id, corrupt.id] } } });
  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: null } });
  const requested = await jsonRequest<{ id: string; status: string }>(`/api/books/${ownerBookId}/exports`, "POST");
  assert.equal(requested.response.status, 202);
  assert.equal(requested.data?.status, "QUEUED");

  let completedExport: Job | null = null;
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const statusResult: { response: Response; data: Job | null } = await jsonRequest<Job>(`/api/books/${ownerBookId}/exports/${requested.data!.id}`);
    assert.equal(statusResult.response.status, 200, JSON.stringify(statusResult.data));
    const currentExport: Job = statusResult.data!;
    if (currentExport.status === "SUCCEEDED" || currentExport.status === "FAILED") { completedExport = currentExport; break; }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!completedExport) throw new Error("A exportação real da API não terminou no prazo.");
  assert.equal(completedExport.status, "SUCCEEDED", completedExport.errorMessage ?? "A exportação real da API falhou.");
  if (!completedExport.downloadUrl) throw new Error("A API não disponibilizou o PDF concluído.");
  const realDownload = await fetch(`${baseUrl}${completedExport.downloadUrl}`);
  assert.equal(realDownload.status, 200);
  assert.equal(realDownload.headers.get("Content-Type"), "application/pdf");
  const realPdf = Buffer.from(await realDownload.arrayBuffer());
  assert.equal(realPdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.ok(realPdf.length > 100);

  for (const schemaVersion of [2, 3] as const) {
    await prisma.bookDesign.upsert({
      where: { bookId: ownerBookId },
      create: {
        bookId: ownerBookId,
        themeId: "classic-novel",
        trimSize: "A5",
        customOptions: { schemaVersion, resolvedDesign: { schemaVersion }, overrides: {} } as never,
      },
      update: {
        themeId: "classic-novel",
        trimSize: "A5",
        customOptions: { schemaVersion, resolvedDesign: { schemaVersion }, overrides: {} } as never,
      },
    });
    const rejectedExport = await jsonRequest<{ error: string }>(`/api/books/${ownerBookId}/exports`, "POST");
    assert.equal(rejectedExport.response.status, 422, `design v${schemaVersion} corrompido deve retornar 422`);
    assert.match(rejectedExport.data?.error ?? "", new RegExp(`design resolvido v${schemaVersion} está corrompido`, "i"));
  }
  process.stdout.write("✓ exportação rejeita design v2/v3 corrompido com 422 e mensagem clara\n");
  process.stdout.write("✓ API autoriza histórico e estados, oculta detalhes internos e baixa PDF real com segurança\n");
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n${serverOutput}\n`);
  process.exitCode = 1;
}).finally(async () => {
  server?.kill();
  await prisma.exportQueueGate.updateMany({ where: { id: 1 }, data: { runningJobId: null } });
  await prisma.book.deleteMany({ where: { id: ownerBookId } });
  await prisma.user.deleteMany({ where: { email: otherEmail } });
  if (storage) await rm(storage, { recursive: true, force: true });
  await prisma.$disconnect();
});
