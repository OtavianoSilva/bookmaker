import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { BookDesignSelectionSchema, type BookDesignSelection } from "@bookmaker/book-schema";
import { createPublicationPackage } from "@bookmaker/publication-engine/package";
import { PUBLICATION_ENGINE_VERSION, ResolvedDesignSchema } from "@bookmaker/publication-engine";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { canonicalJson } from "@/server/books/snapshot-policy";
import { readResolvedBookDesign } from "@/server/books/resolved-design";
import { getPreviewConfig } from "./preview-config";
import { LocalPreviewStorage, type PreviewStorage } from "./preview-storage";
import { previewSessions, type PreviewSession, type PreviewSessionRegistry } from "./preview-sessions";

export type PreviewServiceErrorCode = "BOOK_NOT_FOUND" | "PREVIEW_LIMIT" | "INVALID_DOCUMENT" | "ASSET_UNAVAILABLE" | "PACKAGE_TOO_LARGE" | "GENERATION_TIMEOUT" | "PREVIEW_UNAVAILABLE";
export class PreviewServiceError extends Error {
  constructor(readonly code: PreviewServiceErrorCode, message: string, options?: ErrorOptions) { super(message, options); }
}

type PersistedBookSnapshot = {
  bookId: string;
  ownerId: string;
  title: string;
  subtitle?: string;
  author: string;
  language: string;
  sections: Array<{ id: string; type: string; title: string; position: number; revision: number; content: unknown }>;
  designSelection: BookDesignSelection;
  customOptions: unknown;
};

type PreviewServiceDependencies = {
  storage?: PreviewStorage;
  sessions?: PreviewSessionRegistry;
  createPackage?: typeof createPublicationPackage;
  now?: () => number;
  config?: ReturnType<typeof getPreviewConfig>;
};

export type CreatedPreview = {
  token: string;
  sessionId: string;
  expiresAt: string;
  revisionIdentity: string;
  contentRevisionHash: string;
  designHash: string;
  publicationEngineVersion: string;
  packageHash: string;
  packageBytes: number;
  documentUrl: string;
};

export async function createBookPreview(bookId: string, dependencies: PreviewServiceDependencies = {}): Promise<CreatedPreview> {
  const config = dependencies.config ?? getPreviewConfig();
  const storage = dependencies.storage ?? new LocalPreviewStorage(config);
  const sessions = dependencies.sessions ?? previewSessions;
  const createPackage = dependencies.createPackage ?? createPublicationPackage;
  const now = dependencies.now ?? Date.now;
  const owned = await requireOwnedBook(bookId);
  if (!owned) throw new PreviewServiceError("BOOK_NOT_FOUND", "Livro não encontrado.");

  let snapshot: PersistedBookSnapshot | null;
  try {
    snapshot = await prisma.$transaction(async (tx) => {
      const book = await tx.book.findFirst({
        where: { id: bookId, ownerId: owned.ownerId },
        include: { sections: { orderBy: [{ position: "asc" }, { id: "asc" }] }, design: true },
      });
      if (!book) return null;
      const selection = BookDesignSelectionSchema.parse({ templateId: book.design?.themeId ?? "classic-novel", formatId: book.design?.trimSize ?? "A5" });
      return {
        bookId: book.id,
        ownerId: owned.ownerId,
        title: book.title,
        subtitle: book.subtitle ?? undefined,
        author: book.author,
        language: book.language,
        sections: book.sections.map(({ id, type, title, position, revision, content }) => ({ id, type, title, position, revision, content })),
        designSelection: selection,
        customOptions: book.design?.customOptions ?? {},
      };
    }, { isolationLevel: "RepeatableRead", timeout: 10_000 });
  } catch (error) {
    if (error instanceof PreviewServiceError) throw error;
    throw new PreviewServiceError("PREVIEW_UNAVAILABLE", "Não foi possível capturar a revisão persistida.", { cause: error });
  }
  if (!snapshot) throw new PreviewServiceError("BOOK_NOT_FOUND", "Livro não encontrado.");
  assertNoRemoteImages(snapshot.sections);

  let design;
  try {
    design = ResolvedDesignSchema.parse(await readResolvedBookDesign(snapshot.designSelection, snapshot.customOptions));
  } catch (error) {
    throw new PreviewServiceError("INVALID_DOCUMENT", "O design persistido não pode ser resolvido.", { cause: error });
  }

  const contentRevisionHash = sha256(canonicalJson({
    bookId: snapshot.bookId, title: snapshot.title, subtitle: snapshot.subtitle ?? null, author: snapshot.author,
    language: snapshot.language,
    sections: snapshot.sections.map(({ id, type, title, position, revision, content }) => ({ id, type, title, position, revision, content })),
  }));
  const designHash = sha256(canonicalJson(design));
  const revisionIdentity = sha256(canonicalJson({ bookId: snapshot.bookId, contentRevisionHash, designHash, publicationEngineVersion: PUBLICATION_ENGINE_VERSION }));
  const createdAt = now();
  let sessionDirectoryInfo: { id: string; directory: string };
  try { sessionDirectoryInfo = await storage.createSessionDirectory(); }
  catch (error) { throw new PreviewServiceError("PREVIEW_UNAVAILABLE", "Não foi possível criar o armazenamento temporário.", { cause: error }); }
  const { id: sessionDirectoryId, directory: sessionDirectory } = sessionDirectoryInfo;
  let reserved: { token: string; session: PreviewSession } | null = null;
  let generationTimedOut = false;
  const controller = new AbortController();
  let rejectTimeout!: (error: Error) => void;
  const timeoutError = new Promise<never>((_, reject) => { rejectTimeout = reject; });
  const timeout = setTimeout(() => {
    generationTimedOut = true;
    const error = new PreviewServiceError("GENERATION_TIMEOUT", "A geração do preview excedeu o prazo configurado.");
    controller.abort(error);
    rejectTimeout(error);
  }, config.generationTimeoutMs);

  try {
    reserved = sessions.reserve({
      bookId: snapshot.bookId, ownerId: snapshot.ownerId, contentRevisionHash, revisionIdentity, designHash,
      publicationEngineVersion: PUBLICATION_ENGINE_VERSION, sessionDirectory: sessionDirectoryId,
      createdAt, expiresAt: createdAt + config.ttlMs,
    }, config.maxSessionsPerBook);
    const workspace = path.resolve(process.cwd(), "../..");
    const packageResult = await Promise.race([createPackage({
      book: { title: snapshot.title, subtitle: snapshot.subtitle, author: snapshot.author, language: snapshot.language,
        sections: snapshot.sections.map(({ id, type, title, position, content }) => ({ id, type, title, position, content })) },
      design,
      outputRoot: path.join(sessionDirectory, "package"),
      fontSourceDirectory: path.join(workspace, "templates", "fonts"),
      signal: controller.signal,
      maxPackageBytes: config.maxPackageBytes,
    }), timeoutError]);
    if (generationTimedOut) throw new PreviewServiceError("GENERATION_TIMEOUT", "A geração do preview excedeu o prazo configurado.");
    const packageDirectory = await realpath(packageResult.directory);
    const sessionRealPath = await realpath(sessionDirectory);
    if (!isInside(sessionRealPath, packageDirectory)) throw new PreviewServiceError("PREVIEW_UNAVAILABLE", "O pacote saiu do diretório temporário autorizado.");
    const files = await storage.listPackageFiles(packageDirectory);
    const packageBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (packageBytes > config.maxPackageBytes) throw new PreviewServiceError("PACKAGE_TOO_LARGE", "O pacote de preview excede o limite configurado.");
    const packageHash = await digestPreviewPackage(files);
    const session = sessions.activate(reserved.token, packageDirectory, packageHash);
    return {
      token: reserved.token,
      sessionId: session.id,
      expiresAt: new Date(session.expiresAt).toISOString(),
      revisionIdentity,
      contentRevisionHash,
      designHash,
      publicationEngineVersion: PUBLICATION_ENGINE_VERSION,
      packageHash,
      packageBytes,
      documentUrl: `/api/previews/${reserved.token}/document/index.html`,
    };
  } catch (error) {
    if (reserved) sessions.remove(reserved.token);
    await storage.removeSessionDirectory(sessionDirectoryId).catch(() => undefined);
    if (error instanceof PreviewServiceError) throw error;
    if (error instanceof Error && "code" in error && error.code === "PACKAGE_TOO_LARGE") throw new PreviewServiceError("PACKAGE_TOO_LARGE", "O pacote de preview excede o limite configurado.", { cause: error });
    if (generationTimedOut || controller.signal.aborted) throw new PreviewServiceError("GENERATION_TIMEOUT", "A geração do preview excedeu o prazo configurado.", { cause: error });
    if (error instanceof Error && error.message === "PREVIEW_LIMIT") throw new PreviewServiceError("PREVIEW_LIMIT", "O livro já atingiu o limite de previews simultâneos.");
    if (error instanceof Error && error.message === "PREVIEW_PACKAGE_INVALID") throw new PreviewServiceError("PREVIEW_UNAVAILABLE", "O pacote gerado contém arquivos inválidos.", { cause: error });
    throw new PreviewServiceError("INVALID_DOCUMENT", "O documento ou design não pode ser publicado.", { cause: error });
  } finally {
    clearTimeout(timeout);
  }
}

export async function readPreviewAsset(token: string, assetPath: string, options: PreviewServiceDependencies = {}): Promise<{ body: Buffer; contentType: string; session: PreviewSession } | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const config = options.config ?? getPreviewConfig();
  const sessions = options.sessions ?? previewSessions;
  const storage = options.storage ?? new LocalPreviewStorage(config);
  const session = sessions.get(token, (options.now ?? Date.now)());
  if (!session || !session.packageDirectory) return null;
  const owned = await requireOwnedBook(session.bookId);
  if (!owned || owned.ownerId !== session.ownerId) {
    const removed = sessions.remove(token);
    if (removed) await storage.removeSessionDirectory(removed.sessionDirectory);
    return null;
  }
  try {
    const body = await storage.readPackageFile(session.packageDirectory, assetPath);
    const contentType = assetPath.endsWith(".html") ? "text/html; charset=utf-8" : assetPath.endsWith(".css") ? "text/css; charset=utf-8" : "font/woff2";
    return { body, contentType, session };
  } catch {
    return null;
  }
}

export function getPreviewSessionBookId(token: string): string | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return previewSessions.get(token, Date.now())?.bookId ?? null;
}

export async function cleanupExpiredPreviews(options: PreviewServiceDependencies = {}): Promise<void> {
  const config = options.config ?? getPreviewConfig();
  const storage = options.storage ?? new LocalPreviewStorage(config);
  const sessions = options.sessions ?? previewSessions;
  const now = (options.now ?? Date.now)();
  for (const session of sessions.removeExpired(now)) await storage.removeSessionDirectory(session.sessionDirectory).catch(() => undefined);
  await storage.removeExpiredDirectories(sessions.getActiveDirectoryIds(), now - config.ttlMs).catch(() => undefined);
}

function assertNoRemoteImages(sections: PersistedBookSnapshot["sections"]): void {
  const visit = (value: unknown): boolean => {
    if (!value || typeof value !== "object") return false;
    if (Array.isArray(value)) return value.some(visit);
    const record = value as Record<string, unknown>;
    if (record.type === "image") return true;
    return Object.values(record).some(visit);
  };
  if (sections.some(({ content }) => visit(content))) {
    throw new PreviewServiceError("ASSET_UNAVAILABLE", "Imagens remotas não podem ser carregadas no preview. Assets locais serão disponibilizados quando houver armazenamento editorial de mídia.");
  }
}

export async function digestPreviewPackage(files: Array<{ name: string; path: string; size: number }>): Promise<string> {
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(file.name).update("\0");
    const bytes = await readFile(file.path);
    if (bytes.length !== file.size) throw new Error("PREVIEW_PACKAGE_INVALID");
    hash.update(bytes);
  }
  return hash.digest("hex");
}

function sha256(value: string): string { return createHash("sha256").update(value, "utf8").digest("hex"); }

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

const cleanupConfig = getPreviewConfig();
const cleanupTimer = setInterval(() => { void cleanupExpiredPreviews({ config: cleanupConfig }); }, cleanupConfig.cleanupIntervalMs);
cleanupTimer.unref();
