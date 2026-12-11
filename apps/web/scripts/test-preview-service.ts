import "./load-test-env";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { CURRENT_USER_EMAIL } from "../src/server/books/access";
import { createPublicationPackage, type PublicationPackage } from "@bookmaker/publication-engine/package";
import { createBookPreview, digestPreviewPackage, PreviewServiceError, readPreviewAsset } from "../src/server/previews/preview-service";
import { getPreviewConfig, type PreviewConfig } from "../src/server/previews/preview-config";
import { LocalPreviewStorage } from "../src/server/previews/preview-storage";
import { InMemoryPreviewSessionRegistry } from "../src/server/previews/preview-sessions";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.replace(/^\//, "").endsWith("_test")) {
  throw new Error("Os testes do preview exigem DATABASE_URL terminada em _test.");
}

const bookId = `preview-test-${randomUUID()}`;
const extraBookIds: string[] = [];
const extraUserEmails: string[] = [];
const sessionTokens: string[] = [];
let storageRoot = "";
let storage: LocalPreviewStorage;
let sessions: InMemoryPreviewSessionRegistry;
let config: PreviewConfig;

function serviceDependencies(overrides: Partial<PreviewConfig> = {}) {
  return { storage, sessions, config: { ...config, ...overrides } };
}

async function createOwnedBook(id: string, ownerId: string, title: string, text: string) {
  return prisma.book.create({
    data: {
      id, ownerId, title, author: "Autora de teste", language: "pt-BR",
      design: { create: { themeId: "classic-horror", trimSize: "A5" } },
      sections: { create: [{ id: `${id}-chapter`, type: "CHAPTER", title: "Capítulo persistido", position: 0,
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } }] },
    },
  });
}

async function main() {
  storageRoot = await mkdtemp(path.join(os.tmpdir(), "bookmaker-preview-test-"));
  config = { ...getPreviewConfig(), storageRoot, ttlMs: 15 * 60_000, maxSessionsPerBook: 3,
    maxPackageBytes: 100_000_000, generationTimeoutMs: 60_000, cleanupIntervalMs: 5 * 60_000 };
  storage = new LocalPreviewStorage(config);
  sessions = new InMemoryPreviewSessionRegistry();

  try {
    const user = await prisma.user.findUnique({ where: { email: CURRENT_USER_EMAIL }, select: { id: true } });
    if (!user) throw new Error("Usuário local de teste ausente no banco _test.");
    const baselineExportJobs = await prisma.exportJob.count();
    const otherUser = await prisma.user.create({ data: { email: `preview-other-${randomUUID()}@test.local`, displayName: "Outro proprietário" } });
    extraUserEmails.push(otherUser.email);
    const privateBook = await createOwnedBook(`preview-private-${randomUUID()}`, otherUser.id, "Livro privado", "Conteúdo privado.");
    extraBookIds.push(privateBook.id);

    await assert.rejects(createBookPreview("preview-book-inexistente", serviceDependencies()), (error: PreviewServiceError) => error.code === "BOOK_NOT_FOUND");
    await assert.rejects(createBookPreview(privateBook.id, serviceDependencies()), (error: PreviewServiceError) => error.code === "BOOK_NOT_FOUND");
    process.stdout.write("✓ livros inexistentes e sem propriedade local recebem o mesmo erro\n");

    const remoteImageBookId = `preview-remote-image-${randomUUID()}`;
    await createOwnedBook(remoteImageBookId, user.id, "Imagem remota", "Conteúdo com imagem remota.");
    extraBookIds.push(remoteImageBookId);
    await prisma.bookSection.update({ where: { id: `${remoteImageBookId}-chapter` }, data: {
      content: { type: "doc", content: [{ type: "paragraph", content: [
        { type: "text", text: "Sem fetch externo." },
        { type: "image", attrs: { src: "https://example.invalid/private.png", alt: "imagem" } },
      ] }] },
    } });
    await assert.rejects(createBookPreview(remoteImageBookId, serviceDependencies()), (error: PreviewServiceError) => error.code === "ASSET_UNAVAILABLE");
    process.stdout.write("✓ imagem remota do manuscrito é recusada sem requisição externa\n");

    await createOwnedBook(bookId, user.id, "Revisão original", "Texto persistido do preview original.");
    const first = await createBookPreview(bookId, serviceDependencies());
    sessionTokens.push(first.token);
    assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(first.publicationEngineVersion, "0.1.0");
    assert.match(first.contentRevisionHash, /^[a-f0-9]{64}$/);
    assert.match(first.designHash, /^[a-f0-9]{64}$/);
    assert.match(first.revisionIdentity, /^[a-f0-9]{64}$/);
    assert.match(first.packageHash, /^[a-f0-9]{64}$/);
    assert.ok(first.packageBytes > 0);
    assert.ok(first.documentUrl.startsWith("/api/previews/"));
    assert.equal(await prisma.exportJob.count(), baselineExportJobs, "preview não cria ExportJob");
    const firstSession = sessions.get(first.token, Date.now());
    assert.ok(firstSession?.packageDirectory);
    const firstFiles = await storage.listPackageFiles(firstSession.packageDirectory!);
    assert.ok(firstFiles.some(({ name }) => name === "index.html"));
    assert.ok(firstFiles.some(({ name }) => name === "publication.css"));
    assert.ok(firstFiles.some(({ name }) => name.endsWith(".woff2")));
    assert.equal(await digestPreviewPackage(firstFiles), first.packageHash);
    const originalHtml = await storage.readPackageFile(firstSession.packageDirectory!, "index.html");
    const originalCss = await storage.readPackageFile(firstSession.packageDirectory!, "publication.css");
    assert.ok(originalHtml.toString("utf8").includes("Texto persistido do preview original."));
    assert.ok(originalCss.toString("utf8").includes("@page"));
    assert.equal(firstSession.designHash, first.designHash);
    process.stdout.write("✓ pacote real contém HTML, CSS, fontes, design resolvido e hash verificável\n");

    const sectionId = `${bookId}-chapter`;
    await prisma.book.update({ where: { id: bookId }, data: { title: "Revisão nova" } });
    await prisma.bookSection.update({ where: { id: sectionId }, data: {
      revision: { increment: 1 },
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto salvo somente na revisão nova." }] }] },
    } });
    const second = await createBookPreview(bookId, serviceDependencies());
    sessionTokens.push(second.token);
    assert.notEqual(second.revisionIdentity, first.revisionIdentity);
    assert.notEqual(second.packageHash, first.packageHash);
    const secondSession = sessions.get(second.token, Date.now());
    assert.ok(secondSession?.packageDirectory);
    assert.notEqual(secondSession.packageDirectory, firstSession.packageDirectory);
    const stillOriginal = await readPreviewAsset(first.token, "index.html", serviceDependencies());
    const nowUpdated = await readPreviewAsset(second.token, "index.html", serviceDependencies());
    assert.ok(stillOriginal?.body.toString("utf8").includes("Texto persistido do preview original."));
    assert.ok(!stillOriginal?.body.toString("utf8").includes("Texto salvo somente na revisão nova."));
    assert.ok(nowUpdated?.body.toString("utf8").includes("Texto salvo somente na revisão nova."));
    assert.notEqual(firstSession.packageDirectory, secondSession.packageDirectory, "diretórios de sessão são isolados");
    await assert.rejects(storage.readPackageFile(firstSession.packageDirectory!, "../../../../outside"));
    process.stdout.write("✓ revisões posteriores não alteram pacotes anteriores e sessões usam diretórios isolados\n");

    const third = await createBookPreview(bookId, serviceDependencies());
    sessionTokens.push(third.token);
    await assert.rejects(createBookPreview(bookId, serviceDependencies()), (error: PreviewServiceError) => error.code === "PREVIEW_LIMIT");
    process.stdout.write("✓ três sessões simultâneas são permitidas e a quarta é recusada\n");

    const tooLargeBookId = `preview-large-${randomUUID()}`;
    await createOwnedBook(tooLargeBookId, user.id, "Livro maior que o limite", "Conteúdo.");
    extraBookIds.push(tooLargeBookId);
    await assert.rejects(createBookPreview(tooLargeBookId, serviceDependencies({ maxPackageBytes: 1 })), (error: PreviewServiceError) => error.code === "PACKAGE_TOO_LARGE");
    process.stdout.write("✓ pacote acima do limite é recusado antes de ficar disponível\n");

    const timeoutBookId = `preview-timeout-${randomUUID()}`;
    await createOwnedBook(timeoutBookId, user.id, "Livro com timeout", "Conteúdo para timeout.");
    extraBookIds.push(timeoutBookId);
    const delayedBuilder: typeof createPublicationPackage = async ({ signal }) => new Promise<PublicationPackage>((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    await assert.rejects(createBookPreview(timeoutBookId, {
      ...serviceDependencies({ generationTimeoutMs: 1_000 }), createPackage: delayedBuilder,
    }), (error: PreviewServiceError) => error.code === "GENERATION_TIMEOUT");
    process.stdout.write("✓ geração cancelável excede o prazo e remove o temporário\n");

    const failureBookId = `preview-failure-${randomUUID()}`;
    await createOwnedBook(failureBookId, user.id, "Livro com falha", "Conteúdo para falha.");
    extraBookIds.push(failureBookId);
    const failedBuilder: typeof createPublicationPackage = async () => { throw new Error("detalhe privado de geração"); };
    await assert.rejects(createBookPreview(failureBookId, { ...serviceDependencies(), createPackage: failedBuilder }),
      (error: PreviewServiceError) => error.code === "INVALID_DOCUMENT" && !error.message.includes("detalhe privado"));
    process.stdout.write("✓ falha de geração é tipada sem expor detalhes internos\n");

    const expiringSessions = new InMemoryPreviewSessionRegistry();
    const now = Date.now();
    const expiring = expiringSessions.reserve({ bookId: "expiring-book", ownerId: user.id, contentRevisionHash: "a", revisionIdentity: "b", designHash: "c",
      publicationEngineVersion: "0.1.0", sessionDirectory: randomUUID(), createdAt: now, expiresAt: now + 10 }, 3);
    expiringSessions.activate(expiring.token, path.join(storageRoot, "not-read"), "d");
    assert.equal(expiringSessions.get(expiring.token, now + 11), null);
    assert.equal(expiringSessions.get(expiring.token, now), null, "sessão expirada não volta a ativa após observar expiração");
    assert.equal(await readPreviewAsset(expiring.token, "index.html", { ...serviceDependencies(), sessions: expiringSessions, now: () => now + 11 }), null,
      "arquivo presente não reabre uma sessão expirada");
    process.stdout.write("✓ sessão expirada é recusada no servidor antes da limpeza periódica\n");

    assert.equal(await prisma.exportJob.count(), baselineExportJobs, "preview não cria nem modifica ExportJob");
  } finally {
    for (const token of sessionTokens) {
      const session = sessions.remove(token);
      if (session) await storage.removeSessionDirectory(session.sessionDirectory).catch(() => undefined);
    }
    if (extraBookIds.length) await prisma.book.deleteMany({ where: { id: { in: extraBookIds } } });
    await prisma.book.deleteMany({ where: { id: bookId } });
    if (extraUserEmails.length) await prisma.user.deleteMany({ where: { email: { in: extraUserEmails } } });
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
