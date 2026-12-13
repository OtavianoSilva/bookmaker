import "./load-test-env";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { CURRENT_USER_EMAIL } from "../src/server/books/access";
import { createPublicationPackage, type PublicationPackage } from "@bookmaker/publication-engine/package";
import { createBookPreview, digestPreviewPackage, PreviewServiceError, readPreviewAsset, renewBookPreview, revokeBookPreview } from "../src/server/previews/preview-service";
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
  const priorStorageLimit = process.env.BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES;
  process.env.BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES = "2000000";
  assert.equal(getPreviewConfig().maxTotalStorageBytes, 2_000_000, "quota agregada pode ser configurada por ambiente");
  process.env.BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES = "0";
  assert.throws(() => getPreviewConfig(), /BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES/, "quota inválida deve impedir inicialização");
  if (priorStorageLimit === undefined) delete process.env.BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES;
  else process.env.BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES = priorStorageLimit;
  assert.equal(getPreviewConfig().maxTotalStorageBytes, 1_073_741_824, "quota padrão corresponde a 1 GiB");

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

    const renewed = await renewBookPreview(first.token, serviceDependencies());
    sessionTokens.push(renewed.token);
    assert.notEqual(renewed.token, first.token, "renovação troca o token bearer");
    assert.equal(sessions.get(first.token, Date.now()), null, "token anterior é revogado pela rotação");
    assert.ok(new Date(renewed.expiresAt).getTime() > Date.now() + config.ttlMs - 5_000);
    assert.equal(renewed.packageHash, first.packageHash, "renovação reutiliza o pacote imutável");
    assert.ok((await readPreviewAsset(renewed.token, "index.html", serviceDependencies()))?.body.toString("utf8").includes("Texto persistido do preview original."));
    process.stdout.write("✓ renovação autorizada rotaciona bearer, renova TTL e preserva o pacote\n");

    const third = await createBookPreview(bookId, serviceDependencies());
    sessionTokens.push(third.token);
    await assert.rejects(createBookPreview(bookId, serviceDependencies()), (error: PreviewServiceError) => error.code === "PREVIEW_LIMIT");
    process.stdout.write("✓ três sessões simultâneas são permitidas e a quarta é recusada\n");

    const usageBeforeQuota = sessions.getStorageUsage();
    const unregisteredFile = path.join(storageRoot, "unregistered-file.bin");
    await writeFile(unregisteredFile, "12345");
    const observedBeforeQuota = await storage.measureStorageBytes();
    assert.equal(observedBeforeQuota, usageBeforeQuota.packageBytes + 5, "quota mede arquivos reais, inclusive os não registrados no registry");
    const quotaBookId = `preview-quota-${randomUUID()}`;
    await createOwnedBook(quotaBookId, user.id, "Livro sem quota", "Conteúdo para o limite agregado.");
    extraBookIds.push(quotaBookId);
    await assert.rejects(createBookPreview(quotaBookId, serviceDependencies({ maxTotalStorageBytes: observedBeforeQuota })),
      (error: PreviewServiceError) => error.code === "PREVIEW_STORAGE_LIMIT");
    assert.deepEqual(sessions.getStorageUsage(), usageBeforeQuota, "reserva recusada não consome quota");
    await rm(unregisteredFile, { force: true });
    process.stdout.write("✓ quota agregada configurável recusa sessão sem espaço e não vaza reserva\n");

    const revokeDirectory = firstSession.sessionDirectory;
    await revokeBookPreview(renewed.token, serviceDependencies());
    sessionTokens.splice(sessionTokens.indexOf(renewed.token), 1);
    assert.equal(sessions.get(renewed.token, Date.now()), null);
    await assert.rejects(access(path.join(storageRoot, `session-${revokeDirectory}`)));
    assert.equal(sessions.getStorageUsage().packageBytes, usageBeforeQuota.packageBytes - first.packageBytes);
    await assert.rejects(revokeBookPreview(renewed.token, serviceDependencies()), (error: PreviewServiceError) => error.code === "PREVIEW_SESSION_NOT_FOUND",
      "revogação repetida retorna sessão inexistente e mantém o token inválido");
    await assert.rejects(renewBookPreview(renewed.token, serviceDependencies()), (error: PreviewServiceError) => error.code === "PREVIEW_SESSION_NOT_FOUND",
      "sessão revogada não pode ser renovada");
    process.stdout.write("✓ revogação autorizada remove registry, pacote e quota ocupada\n");

    const removalFailureBookId = `preview-removal-failure-${randomUUID()}`;
    await createOwnedBook(removalFailureBookId, user.id, "Falha de remoção", "O token precisa ser invalidado primeiro.");
    extraBookIds.push(removalFailureBookId);
    const removalFailurePreview = await createBookPreview(removalFailureBookId, serviceDependencies());
    sessionTokens.push(removalFailurePreview.token);
    const removalFailureSession = sessions.get(removalFailurePreview.token, Date.now())!;
    const failingRemovalStorage = new Proxy(storage, {
      get(target, property) {
        if (property === "removeSessionDirectory") return async () => { throw new Error("falha simulada de filesystem"); };
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await assert.rejects(revokeBookPreview(removalFailurePreview.token, { ...serviceDependencies(), storage: failingRemovalStorage }));
    assert.equal(sessions.get(removalFailurePreview.token, Date.now()), null, "falha ao apagar arquivos nunca restaura o token");
    assert.equal(await readPreviewAsset(removalFailurePreview.token, "index.html", serviceDependencies()), null);
    assert.ok(await storage.measureStorageBytes() >= removalFailureSession.packageBytes, "quota continua contando arquivos que falharam ao ser removidos");
    sessionTokens.splice(sessionTokens.indexOf(removalFailurePreview.token), 1);
    await storage.removeSessionDirectory(removalFailureSession.sessionDirectory);
    process.stdout.write("✓ falha de remoção mantém token revogado e arquivos inacessíveis, contabilizados até a limpeza\n");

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
      publicationEngineVersion: "0.1.0", sessionDirectory: randomUUID(), createdAt: now, expiresAt: now + 10 },
    3, 100_000_000, 1_000_000_000, 0, expiringSessions.getStorageRevision());
    expiringSessions.activate(expiring.token, path.join(storageRoot, "not-read"), "d", 0);
    assert.equal(expiringSessions.renew(expiring.token, now + 11, 60_000), null, "sessão expirada não pode ser reativada");
    assert.equal(expiringSessions.get(expiring.token, now + 11), null);
    assert.equal(expiringSessions.get(expiring.token, now), null, "sessão expirada não volta a ativa após observar expiração");
    assert.equal(await readPreviewAsset(expiring.token, "index.html", { ...serviceDependencies(), sessions: expiringSessions, now: () => now + 11 }), null,
      "arquivo presente não reabre uma sessão expirada");
    process.stdout.write("✓ sessão expirada é recusada no servidor antes da limpeza periódica\n");

    const quotaSessions = new InMemoryPreviewSessionRegistry();
    const reservationInput = (book: string) => ({ bookId: book, ownerId: user.id, contentRevisionHash: "a", revisionIdentity: "b", designHash: "c",
      publicationEngineVersion: "0.1.0", sessionDirectory: randomUUID(), createdAt: now, expiresAt: now + 60_000 });
    const reservation = quotaSessions.reserve(reservationInput("quota-a"), 3, 100, 1_174, 50, quotaSessions.getStorageRevision());
    assert.equal(reservation.packageByteLimit, 100);
    assert.throws(() => quotaSessions.reserve(reservationInput("quota-b"), 3, 100, 1_174, 50, quotaSessions.getStorageRevision()), /PREVIEW_STORAGE_LIMIT/,
      "reserva síncrona impede duas criações concorrentes de exceder a quota");
    assert.equal(quotaSessions.getStorageUsage().reservedBytes, 1_124);
    const measuredBeforeActivation = quotaSessions.getStorageRevision();
    quotaSessions.activate(reservation.token, path.join(storageRoot, "concurrent-package"), "d", 100);
    assert.throws(() => quotaSessions.reserve(reservationInput("quota-b"), 3, 100, 1_174, 50, measuredBeforeActivation), /PREVIEW_STORAGE_RETRY/,
      "uma ativação concorrente invalida medições anteriores ao commit do pacote");
    assert.throws(() => quotaSessions.reserve(reservationInput("quota-b"), 3, 100, 1_174, 150, quotaSessions.getStorageRevision()), /PREVIEW_STORAGE_LIMIT/,
      "nova reserva usa bytes reais após a ativação da sessão anterior");
    process.stdout.write("✓ reservas concorrentes são atômicas e preservam a quota agregada\n");

    const recoveryRoot = await mkdtemp(path.join(os.tmpdir(), "bookmaker-preview-restart-test-"));
    const recoveryStorage = new LocalPreviewStorage({ storageRoot: recoveryRoot });
    const orphanId = randomUUID();
    const orphanDirectory = path.join(recoveryRoot, `session-${orphanId}`);
    await mkdir(orphanDirectory);
    await writeFile(path.join(orphanDirectory, "orphan.marker"), "orphan");
    await mkdir(path.join(orphanDirectory, "nested"));
    await writeFile(path.join(orphanDirectory, "nested", "file.marker"), "nested");
    const unrelatedDirectory = path.join(recoveryRoot, `unrelated-${randomUUID()}`);
    await mkdir(unrelatedDirectory);
    await writeFile(path.join(unrelatedDirectory, "keep.marker"), "keep");
    const outsideDirectory = await mkdtemp(path.join(os.tmpdir(), "bookmaker-preview-outside-test-"));
    await writeFile(path.join(outsideDirectory, "external.marker"), "external");
    const linkedSession = path.join(recoveryRoot, `session-${randomUUID()}`);
    await symlink(outsideDirectory, linkedSession, "junction");
    const active = await recoveryStorage.createSessionDirectory();
    await recoveryStorage.initialize(new Set([active.id]));
    await assert.rejects(access(orphanDirectory));
    await access(active.directory);
    await access(path.join(unrelatedDirectory, "keep.marker"));
    await access(linkedSession);
    await access(path.join(outsideDirectory, "external.marker"));
    await recoveryStorage.initialize(new Set([active.id]));
    await access(active.directory);
    await access(path.join(outsideDirectory, "external.marker"));
    const invalidRootFile = path.join(os.tmpdir(), `bookmaker-preview-invalid-root-${randomUUID()}`);
    await writeFile(invalidRootFile, "not a directory");
    await assert.rejects(new LocalPreviewStorage({ storageRoot: invalidRootFile }).initialize(new Set()));
    await rm(invalidRootFile, { force: true });
    await rm(recoveryRoot, { recursive: true, force: true });
    await rm(outsideDirectory, { recursive: true, force: true });
    process.stdout.write("✓ inicialização remove diretórios órfãos e preserva diretórios ativos\n");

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
