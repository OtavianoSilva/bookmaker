import "./load-test-env";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { CURRENT_USER_EMAIL } from "../src/server/books/access";
import {
  claimNextExportJob, enqueueBookExport, enforceExportRetention, recoverAndRunExports,
  removeExportFileKeys, resolveStorageKey, transitionExportJob,
} from "../src/server/exports/export-service";
import { createResolvedBookDesign, resolvedDesignOptions } from "../src/server/books/resolved-design";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.replace(/^\//, "").endsWith("_test")) {
  throw new Error("Os testes de exportação exigem DATABASE_URL terminada em _test.");
}
let storage = "";
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bookId = "export-test-book-" + randomUUID();
const extraBookIds: string[] = [];
const extraUserEmails: string[] = [];
const validContent = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto congelado da exportação." }] }] };

async function waitForJob(id: string) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const job = await prisma.exportJob.findUnique({ where: { id } });
    if (job && (job.status === "SUCCEEDED" || job.status === "FAILED")) return job;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("A exportação de integração não terminou no prazo.");
}

async function makeJob(id: string, status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED", options: Record<string, unknown> = {}) {
  return prisma.exportJob.create({ data: {
    id, bookId, status, themeId: "classic-novel", trimSize: "A5", ...options,
  } as never });
}

async function main() {
storage = await mkdtemp(path.join(os.tmpdir(), "bookmaker-export-test-"));
process.env.BOOKMAKER_EXPORT_STORAGE_DIR = storage;
try {
  const user = await prisma.user.findUnique({ where: { email: CURRENT_USER_EMAIL }, select: { id: true } });
  if (!user) throw new Error("Usuário local de teste ausente.");
  await prisma.book.create({ data: {
    id: bookId, ownerId: user.id, title: "Livro congelado", author: "Autora de teste", language: "pt-BR",
    sections: { create: [{ id: bookId + "-chapter", type: "CHAPTER", title: "Capítulo congelado", position: 0, content: validContent }] },
  } });

  const transitionId = "export-transition-" + randomUUID();
  await makeJob(transitionId, "QUEUED");
  assert.equal(await transitionExportJob(transitionId, "QUEUED", "RUNNING", { startedAt: new Date() }), true);
  assert.equal(await transitionExportJob(transitionId, "QUEUED", "RUNNING"), false, "a atualização condicional não repete uma transição");
  assert.equal(await transitionExportJob(transitionId, "RUNNING", "SUCCEEDED", { finishedAt: new Date() }), true);
  await assert.rejects(transitionExportJob(transitionId, "SUCCEEDED", "FAILED"), (error: Error & { code?: string }) => error.code === "INVALID_TRANSITION");
  assert.equal((await prisma.exportJob.findUniqueOrThrow({ where: { id: transitionId } })).status, "SUCCEEDED");
  process.stdout.write("✓ transições condicionais válidas, inválidas e estado terminal imutável\n");

  const otherUser = await prisma.user.create({ data: { email: "export-other-" + randomUUID() + "@test.local", displayName: "Outro" } });
  extraUserEmails.push(otherUser.email);
  const otherBook = await prisma.book.create({ data: { ownerId: otherUser.id, title: "Privado", author: "Outra" } });
  extraBookIds.push(otherBook.id);
  await assert.rejects(enqueueBookExport(otherBook.id), (error: Error & { code?: string }) => error.code === "BOOK_NOT_FOUND");
  process.stdout.write("✓ livro de outro proprietário recusado\n");

  const secret = "TEXTO_MANUSCRITO_PRIVADO_ERRO";
  const invalidBook = await prisma.book.create({ data: {
    ownerId: user.id, title: "Documento inválido", author: "Autora",
    sections: { create: [{ type: "CHAPTER", title: "Seção inválida", position: 0,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: secret }, { type: "unknownNode" }] }] } }] },
  } });
  extraBookIds.push(invalidBook.id);
  await assert.rejects(enqueueBookExport(invalidBook.id), (error: Error & { code?: string }) => error.code === "INVALID_DOCUMENT" && !error.message.includes(secret));
  process.stdout.write("✓ erro de documento inválido não contém texto do manuscrito\n");

  process.env.BOOKMAKER_EXPORT_QUEUE_LIMIT = "1";
  const queuedForLimit = await makeJob("export-queue-limit-" + randomUUID(), "QUEUED");
  await assert.rejects(enqueueBookExport(bookId), (error: Error & { code?: string }) => error.code === "QUEUE_FULL" && /limite/.test(error.message));
  await prisma.exportJob.delete({ where: { id: queuedForLimit.id } });
  delete process.env.BOOKMAKER_EXPORT_QUEUE_LIMIT;
  process.stdout.write("✓ limite de jobs em fila recusa nova exportação com mensagem clara\n");

  for (const invalid of ["../escape.pdf", "/outside/file.pdf", "pdf\\\\escape.pdf"]) {
    assert.throws(() => resolveStorageKey(storage, invalid));
  }
  process.stdout.write("✓ caminhos fora do armazenamento controlado são rejeitados\n");

  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: null } });
  const claimA = await makeJob("export-claim-a-" + crypto.randomUUID(), "QUEUED");
  const claimB = await makeJob("export-claim-b-" + crypto.randomUUID(), "QUEUED");
  const claimC = await makeJob("export-claim-c-" + crypto.randomUUID(), "QUEUED");
  const claims = await Promise.all([claimNextExportJob(), claimNextExportJob(), claimNextExportJob()]);
  const claimDiagnostics = {
    results: claims.map((claim) => claim?.id ?? null),
    runningJobs: await prisma.exportJob.findMany({ where: { status: "RUNNING" }, select: { id: true } }),
    queuedFixtures: await prisma.exportJob.findMany({ where: { id: { in: [claimA.id, claimB.id] } }, select: { id: true, status: true } }),
    gate: await prisma.exportQueueGate.findUnique({ where: { id: 1 }, select: { runningJobId: true } }),
  };
  assert.equal(claims.filter(Boolean).length, 1, JSON.stringify(claimDiagnostics));
  assert.equal(claimDiagnostics.runningJobs.length, 1, "uma reivindicação simultânea deixa exatamente um job RUNNING");
  const claimed = claims.find(Boolean)!;
  await transitionExportJob(claimed.id, "RUNNING", "FAILED", { finishedAt: new Date(), errorCode: "INTERRUPTED", errorMessage: "Interrompida." });
  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: null } });
  for (const id of [claimA.id, claimB.id, claimC.id]) {
    const job = await prisma.exportJob.findUniqueOrThrow({ where: { id } });
    if (job.status === "QUEUED") await transitionExportJob(id, "QUEUED", "FAILED", { finishedAt: new Date(), errorCode: "PACKAGE_MISSING", errorMessage: "Pacote ausente." });
  }
  process.stdout.write(`✓ reivindicações concorrentes produzem um único job RUNNING (${JSON.stringify(claimDiagnostics.results)})\n`);

  const v2CatalogDesign = await createResolvedBookDesign({ templateId: "classic-novel", formatId: "A5" });
  const v2ThemeCss = `${v2CatalogDesign.themeCss}\n.book-publication[data-v2-queued-job=\"preserved\"] { --queued-v2-marker: preserved; }`;
  await prisma.bookDesign.upsert({
    where: { bookId },
    create: {
      bookId,
      themeId: "classic-novel",
      trimSize: "A5",
      customOptions: resolvedDesignOptions({ ...v2CatalogDesign, schemaVersion: 3, themeCss: v2ThemeCss }, {}),
    },
    update: {
      themeId: "classic-novel",
      trimSize: "A5",
      customOptions: {
        schemaVersion: 2,
        resolvedDesign: { ...v2CatalogDesign, schemaVersion: 2, themeCss: v2ThemeCss },
      } as never,
    },
  });
  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: "export-v2-compatibility-test" } });
  const created = await enqueueBookExport(bookId);
  await prisma.exportJob.update({
    where: { id: created.id },
    data: { resolvedDesign: { ...v2CatalogDesign, schemaVersion: 2, themeCss: v2ThemeCss } },
  });
  const queuedV2 = await prisma.exportJob.findUniqueOrThrow({ where: { id: created.id }, select: { status: true, resolvedDesign: true } });
  assert.equal(queuedV2.status, "QUEUED");
  assert.equal((queuedV2.resolvedDesign as { schemaVersion?: number } | null)?.schemaVersion, 2);
  assert.match(JSON.stringify(queuedV2.resolvedDesign), /queued-v2-marker/);
  await recoverAndRunExports();
  await prisma.book.update({ where: { id: bookId }, data: { title: "Título alterado depois da fila" } });
  await prisma.bookSection.update({ where: { id: bookId + "-chapter" }, data: {
    title: "Capítulo alterado depois da fila",
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto editado depois da fila." }] }] },
  } });
  const finished = await waitForJob(created.id);
  assert.equal(finished.status, "SUCCEEDED", finished.errorMessage ?? "exportação falhou");
  assert.equal(finished.contentHash, created.contentHash);
  assert.ok(finished.outputKey);
  const pdfPath = resolveStorageKey(storage, finished.outputKey!);
  const pdf = await readFile(pdfPath);
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  const pdfjsPath = path.resolve(appDir, "../../packages/publication-engine/node_modules/pdfjs-dist/legacy/build/pdf.mjs");
  type ParsedPdf = {
    numPages: number;
    getPage: (number: number) => Promise<{ getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }>;
  };
  const pdfjs = await import(pathToFileURL(pdfjsPath).href) as { getDocument: (options: { data: Uint8Array }) => { promise: Promise<ParsedPdf>; destroy: () => Promise<void> } };
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  const parsed = await loadingTask.promise;
  const extracted: string[] = [];
  for (let index = 1; index <= parsed.numPages; index++) {
    const page = await parsed.getPage(index);
    extracted.push((await page.getTextContent()).items.map((item) => item.str ?? "").join(" "));
  }
  const pdfText = extracted.join(" ").toLocaleLowerCase("pt-BR");
  assert.ok(pdfText.includes("capítulo congelado"), "PDF usa o título da seção congelado na fila");
  assert.ok(pdfText.includes("exto congelado"), "PDF usa o conteúdo congelado na fila");
  assert.ok(!pdfText.includes("capítulo alterado depois da fila"));
  assert.ok(!pdfText.includes("exto editado depois da fila"));
  await loadingTask.destroy();
  process.stdout.write("✓ serviço gera PDF real pela CLI e mantém o conteúdo congelado ao enfileirar\n");

  const orphan = await makeJob("export-orphan-" + crypto.randomUUID(), "RUNNING", { startedAt: new Date() });
  const missing = await makeJob("export-missing-package-" + crypto.randomUUID(), "QUEUED");
  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: orphan.id } });
  await recoverAndRunExports();
  const recoveredOrphan = await prisma.exportJob.findUniqueOrThrow({ where: { id: orphan.id } });
  const recoveredMissing = await prisma.exportJob.findUniqueOrThrow({ where: { id: missing.id } });
  assert.equal(recoveredOrphan.status, "FAILED");
  assert.equal(recoveredOrphan.errorCode, "INTERRUPTED");
  assert.equal(recoveredMissing.status, "FAILED");
  assert.equal(recoveredMissing.errorCode, "PACKAGE_MISSING");
  process.stdout.write("✓ recuperação falha RUNNING órfão e QUEUED sem pacote íntegro\n");

  await prisma.exportQueueGate.update({ where: { id: 1 }, data: { runningJobId: "startup-test-blocker" } });
  const frozenQueued = await enqueueBookExport(bookId);
  assert.equal((await prisma.exportJob.findUniqueOrThrow({ where: { id: frozenQueued.id } })).status, "QUEUED");
  await recoverAndRunExports();
  const continued = await waitForJob(frozenQueued.id);
  assert.equal(continued.status, "SUCCEEDED", continued.errorMessage ?? "pacote íntegro não continuou após recuperação");
  process.stdout.write("✓ recuperação mantém e executa QUEUED com pacote íntegro\n");

  process.env.BOOKMAKER_EXPORT_RETENTION = "1";
  const olderKey = "pdf/" + randomUUID() + ".pdf", newerKey = "pdf/" + randomUUID() + ".pdf";
  for (const key of [olderKey, newerKey]) {
    const file = resolveStorageKey(storage, key); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, "%PDF-test");
  }
  const old = await makeJob("export-retention-old-" + randomUUID(), "SUCCEEDED", { outputKey: olderKey, finishedAt: new Date(Date.now() - 10_000) });
  const recent = await makeJob("export-retention-new-" + randomUUID(), "SUCCEEDED", { outputKey: newerKey, finishedAt: new Date() });
  await enforceExportRetention(bookId);
  await assert.rejects(readFile(resolveStorageKey(storage, olderKey)));
  assert.equal((await readFile(resolveStorageKey(storage, newerKey))).toString(), "%PDF-test");
  assert.ok(await prisma.exportJob.findUnique({ where: { id: old.id } }));
  assert.ok(await prisma.exportJob.findUnique({ where: { id: recent.id } }));
  await removeExportFileKeys([newerKey]);
  await assert.rejects(readFile(resolveStorageKey(storage, newerKey)));
  delete process.env.BOOKMAKER_EXPORT_RETENTION;
  process.stdout.write("✓ retenção apaga artefato antigo sem apagar histórico; limpeza do livro remove arquivos\n");
} finally {
  await prisma.exportQueueGate.updateMany({ where: { id: 1 }, data: { runningJobId: null } });
  await prisma.book.deleteMany({ where: { id: { in: [bookId, ...extraBookIds] } } });
  await prisma.user.deleteMany({ where: { email: { in: extraUserEmails } } });
  await rm(storage, { recursive: true, force: true });
  await prisma.$disconnect();
}
}
void main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.stack : String(error)) + "\n");
  process.exitCode = 1;
});
