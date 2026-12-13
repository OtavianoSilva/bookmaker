import "./load-test-env";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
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
  throw new Error("O smoke test de preview exige DATABASE_URL terminada em _test.");
}

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextCli = path.join(appDirectory, "node_modules", "next", "dist", "bin", "next");
const bookId = `preview-runtime-${randomUUID()}`;
const authorizationBookId = `preview-runtime-auth-${randomUUID()}`;
const otherUserEmail = `preview-runtime-other-${randomUUID()}@test.local`;
let baseUrl = "";
let storageRoot = "";
let otherUserId = "";
let ownerId = "";
let server: ReturnType<typeof spawn> | undefined;
let serverOutput = "";

async function waitForServer(): Promise<void> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server?.exitCode !== null) throw new Error(`Next encerrou antes de iniciar.\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/books`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch { /* aguarda o servidor de produção iniciar */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Next não iniciou no prazo.\n${serverOutput}`);
}

async function main(): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: CURRENT_USER_EMAIL }, select: { id: true } });
  if (!user) throw new Error("Usuário local de teste ausente no banco _test.");
  ownerId = user.id;
  const otherUser = await prisma.user.create({ data: { email: otherUserEmail, displayName: "Outro proprietário" } });
  otherUserId = otherUser.id;
  const book = await prisma.book.create({
    data: {
      id: bookId, ownerId: user.id, title: "Smoke preview", author: "Autora de teste", language: "pt-BR",
      design: { create: { themeId: "classic-novel", trimSize: "A5" } },
      sections: { create: [{ type: "CHAPTER", title: "Capítulo", position: 0,
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Documento do runtime real." }] }] } }] },
    },
  });
  await prisma.book.create({
    data: {
      id: authorizationBookId, ownerId: user.id, title: "Smoke autorização", author: "Autora de teste", language: "pt-BR",
      sections: { create: [{ type: "CHAPTER", title: "Capítulo", position: 0,
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Sessão para teste de propriedade." }] }] } }] },
    },
  });

  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  baseUrl = `http://127.0.0.1:${port}`;
  storageRoot = await mkdtemp(path.join(os.tmpdir(), "bookmaker-preview-runtime-"));
  const orphanId = randomUUID();
  const orphanDirectory = path.join(storageRoot, `session-${orphanId}`);
  await mkdir(orphanDirectory);
  await writeFile(path.join(orphanDirectory, "orphan.marker"), "orphan");
  const serverEnvironment: NodeJS.ProcessEnv = {
    ...process.env,
    BOOKMAKER_PREVIEW_STORAGE_DIR: storageRoot,
    BOOKMAKER_PREVIEW_TTL_MS: "60000",
  };
  delete serverEnvironment.NODE_OPTIONS;
  server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: appDirectory, env: serverEnvironment, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  server.stdout?.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-4000); });
  server.stderr?.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-4000); });

  await waitForServer();
  const createdResponse = await fetch(`${baseUrl}/api/books/${book.id}/previews`, { method: "POST", signal: AbortSignal.timeout(70_000) });
  const createdBody = await createdResponse.text();
  assert.equal(createdResponse.status, 201, createdBody);
  const created = JSON.parse(createdBody) as { documentUrl: string; expiresAt: string; packageHash: string };
  await assert.rejects(access(orphanDirectory));
  assert.match(created.packageHash, /^[a-f0-9]{64}$/);

  const documentResponse = await fetch(new URL(created.documentUrl, baseUrl));
  assert.equal(documentResponse.status, 200);
  assert.equal(documentResponse.headers.get("cache-control"), "private, no-store");
  assert.equal(documentResponse.headers.get("x-content-type-options"), "nosniff");
  const html = await documentResponse.text();
  assert.ok(html.includes("Documento do runtime real."));
  const cssPath = html.match(/href=["']([^"']+\.css)["']/i)?.[1];
  assert.ok(cssPath, "HTML deve apontar para CSS local");
  const cssResponse = await fetch(new URL(cssPath, new URL(created.documentUrl, baseUrl)));
  assert.equal(cssResponse.status, 200);
  const css = await cssResponse.text();
  assert.ok(css.includes("@page"));
  const fontPath = css.match(/url\(["']?([^)'";]+\.woff2)["']?\)/i)?.[1];
  assert.ok(fontPath, "CSS deve apontar para fonte local WOFF2");
  const fontResponse = await fetch(new URL(fontPath, new URL(cssPath, new URL(created.documentUrl, baseUrl))));
  assert.equal(fontResponse.status, 200);
  assert.equal(fontResponse.headers.get("content-type"), "font/woff2");
  assert.ok((await fontResponse.arrayBuffer()).byteLength > 0);
  process.stdout.write("✓ next start cria preview real e serve HTML, CSS e fonte pela mesma sessão\n");

  const originalDocumentUrl = new URL(created.documentUrl, baseUrl);
  const [, , , sessionToken] = originalDocumentUrl.pathname.split("/");
  assert.ok(sessionToken);
  const renewedResponse = await fetch(`${baseUrl}/api/previews/${sessionToken}/renew`, { method: "POST" });
  assert.equal(renewedResponse.status, 200);
  const renewed = await renewedResponse.json() as { documentUrl: string; expiresAt: string; packageHash: string };
  assert.equal(renewed.packageHash, created.packageHash);
  assert.ok(new Date(renewed.expiresAt).getTime() > new Date(created.expiresAt).getTime());
  assert.equal((await fetch(originalDocumentUrl)).status, 404, "token anterior à renovação deve deixar de funcionar");
  assert.equal((await fetch(new URL(renewed.documentUrl, baseUrl))).status, 200);
  const renewedToken = new URL(renewed.documentUrl, baseUrl).pathname.split("/")[3]!;
  process.stdout.write("✓ endpoint renova sessão autorizada e rotaciona token sem regenerar pacote\n");

  const revokeBookResponse = await fetch(`${baseUrl}/api/books/${authorizationBookId}/previews`, { method: "POST" });
  assert.equal(revokeBookResponse.status, 201);
  const revokeBookSession = await revokeBookResponse.json() as { documentUrl: string };
  const revokeToken = new URL(revokeBookSession.documentUrl, baseUrl).pathname.split("/")[3]!;
  await prisma.book.update({ where: { id: authorizationBookId }, data: { ownerId: otherUserId } });
  assert.equal((await fetch(`${baseUrl}/api/previews/${revokeToken}/renew`, { method: "POST" })).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/previews/${revokeToken}`, { method: "DELETE" })).status, 404);
  await prisma.book.update({ where: { id: authorizationBookId }, data: { ownerId } });
  assert.equal((await fetch(`${baseUrl}/api/previews/${revokeToken}`, { method: "DELETE" })).status, 204);
  assert.equal((await fetch(`${baseUrl}/api/previews/${revokeToken}`, { method: "DELETE" })).status, 404, "revogação repetida retorna sessão inexistente");
  assert.equal((await fetch(`${baseUrl}/api/previews/${revokeToken}/renew`, { method: "POST" })).status, 404, "sessão revogada não pode ser renovada");
  assert.equal((await fetch(new URL(revokeBookSession.documentUrl, baseUrl))).status, 404);
  process.stdout.write("✓ renovação e revogação exigem propriedade e revogação invalida os assets\n");

  assert.equal((await fetch(`${baseUrl}/api/previews/${renewedToken}`, { method: "DELETE" })).status, 204);
  assert.equal((await fetch(new URL(renewed.documentUrl, baseUrl))).status, 404);

  const invalidTokenUrl = new URL(created.documentUrl, baseUrl);
  invalidTokenUrl.pathname = invalidTokenUrl.pathname.replace(/\/previews\/[^/]+\//, "/previews/invalido/");
  assert.equal((await fetch(invalidTokenUrl)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/previews/invalido/renew`, { method: "POST" })).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/previews/invalido`, { method: "DELETE" })).status, 404);
  process.stdout.write("✓ token inválido recebe 404\n");

  const expiringResponse = await fetch(`${baseUrl}/api/books/${book.id}/previews`, { method: "POST" });
  assert.equal(expiringResponse.status, 201);
  const expiring = await expiringResponse.json() as { documentUrl: string; expiresAt: string };
  const expiryDelay = Math.max(0, new Date(expiring.expiresAt).getTime() - Date.now() + 1_000);
  await new Promise((resolve) => setTimeout(resolve, expiryDelay));
  assert.equal((await fetch(new URL(expiring.documentUrl, baseUrl))).status, 404);
  process.stdout.write("✓ sessão expirada recebe 404 no servidor após TTL de 60 segundos\n");
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n${serverOutput}\n`);
  process.exitCode = 1;
}).finally(async () => {
  server?.kill();
  await prisma.book.deleteMany({ where: { id: { in: [bookId, authorizationBookId] } } });
  await prisma.user.deleteMany({ where: { email: otherUserEmail } });
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
  await prisma.$disconnect();
});
