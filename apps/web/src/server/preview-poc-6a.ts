import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BookDesignSelectionSchema } from "@bookmaker/book-schema";
import { generatePublicationCss, listPublicationFontAssets, resolveDesign } from "@bookmaker/publication-engine";
import { createPublicationPackage } from "@bookmaker/publication-engine/package";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { loadTemplateCatalog } from "@/server/templates/catalog";

const IMAGE_SENTINEL = "https://poc.invalid/bookmaker-asset.svg";
const IMAGE_ASSET = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240"><rect width="480" height="240" fill="#e8e2d2"/><path d="M0 200 130 70l105 110 75-90 170 120v30H0Z" fill="#52634b"/><circle cx="350" cy="65" r="28" fill="#c28b49"/></svg>`;
const SESSION_TTL_MS = 5 * 60_000;
const VIEWER_ORIGIN = process.env.BOOKMAKER_PREVIEW_POC_VIEWER_ORIGIN ?? "http://127.0.0.1:4173";
const TEMP_ROOT = path.join(os.tmpdir(), "bookmaker-preview-poc-6a");

type Session = { token: string; bookId: string; ownerId: string; directory: string; expiresAt: number };
type SessionStore = Map<string, Session>;
const globalSessions = globalThis as typeof globalThis & { __bookmakerPreviewPoc6a?: SessionStore };
const sessions = globalSessions.__bookmakerPreviewPoc6a ??= new Map();

export function previewPocEnabled(): boolean {
  return process.env.BOOKMAKER_PREVIEW_POC_6A === "true";
}

export function getPreviewPocSessionBookId(token: string): string | null {
  return sessions.get(token)?.bookId ?? null;
}

export async function createPreviewPocSession(input: { bookId: string; templateId: string; formatId: string }) {
  if (!previewPocEnabled()) throw new Error("POC desabilitada.");
  const selection = BookDesignSelectionSchema.safeParse({ templateId: input.templateId, formatId: input.formatId });
  if (!selection.success) throw new Error("Cenário de publicação inválido.");

  const authorized = await requireOwnedBook(input.bookId);
  if (!authorized) throw new Error("Livro não encontrado.");
  const book = await prisma.book.findFirst({
    where: { id: input.bookId, ownerId: authorized.ownerId },
    include: { sections: { orderBy: { position: "asc" } } },
  });
  if (!book || book.sections.length === 0) throw new Error("Livro de demonstração vazio ou indisponível.");

  const templates = await loadTemplateCatalog();
  const template = templates.find(({ manifest }) => manifest.id === selection.data.templateId);
  if (!template) throw new Error("Template indisponível.");
  const design = resolveDesign({ ...template, formatId: selection.data.formatId });
  const publicationBook = {
    title: book.title,
    subtitle: book.subtitle ?? undefined,
    author: book.author,
    language: book.language,
    sections: book.sections.map((section, index) => ({
      id: section.id,
      type: section.type,
      title: section.title,
      position: section.position,
      content: index === book.sections.findIndex(({ type }) => type === "CHAPTER")
        ? appendPocImage(section.content)
        : section.content,
    })),
  };

  await mkdir(TEMP_ROOT, { recursive: true });
  const outputRoot = await mkdtemp(path.join(TEMP_ROOT, "session-"));
  let directory = outputRoot;
  try {
    const publication = await createPublicationPackage({
      book: publicationBook,
      design,
      outputRoot,
      fontSourceDirectory: path.resolve(process.cwd(), "../../templates/fonts"),
    });
    directory = publication.directory;
    const html = (await readFile(publication.htmlPath, "utf8"))
      .replace(IMAGE_SENTINEL, "./fixture.svg");
    if (!html.includes("./fixture.svg")) throw new Error("O fixture de imagem não foi serializado pelo Publication Engine.");
    await writeFile(publication.htmlPath, html, "utf8");
    const css = generatePublicationCss(design);
    if (!css.success) throw new Error(css.error);
    const fontAssets = listPublicationFontAssets(design);
    const token = randomBytes(32).toString("base64url");
    const session: Session = {
      token,
      bookId: book.id,
      ownerId: authorized.ownerId,
      directory,
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    sessions.set(token, session);
    return {
      token,
      bookId: book.id,
      templateId: design.templateId,
      formatId: design.formatId,
      widthMm: design.widthMm,
      heightMm: design.heightMm,
      fontFamily: design.typography.family.split(",", 1)[0]?.trim(),
      fontAssets,
      documentUrl: `http://127.0.0.1:3000/api/poc-preview-6a/document/${token}/index.html`,
      viewerOrigin: VIEWER_ORIGIN,
      expiresAt: new Date(session.expiresAt).toISOString(),
    };
  } catch (error) {
    await rm(outputRoot, { recursive: true, force: true });
    throw error;
  }
}

function appendPocImage(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const document = structuredClone(raw) as { type?: unknown; content?: unknown };
  if (document.type !== "doc" || !Array.isArray(document.content)) return raw;
  document.content.push({ type: "paragraph", content: [{ type: "image", attrs: { src: IMAGE_SENTINEL, alt: "Ilustração local de teste do Viewer" } }] });
  return document;
}

function expireSessions() {
  const expired = [...sessions.values()].filter(({ expiresAt }) => expiresAt <= Date.now());
  for (const session of expired) {
    sessions.delete(session.token);
    void rm(path.dirname(session.directory), { recursive: true, force: true });
  }
}

export async function readPreviewPocAsset(token: string, assetPath: string, origin: string | null) {
  expireSessions();
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) return { status: 404 as const };
  const owned = await requireOwnedBook(session.bookId);
  if (!owned || owned.ownerId !== session.ownerId) {
    sessions.delete(token);
    await rm(path.dirname(session.directory), { recursive: true, force: true });
    return { status: 404 as const };
  }

  const allowedOrigin = origin === VIEWER_ORIGIN ? origin : null;
  if (origin && !allowedOrigin) return { status: 403 as const };
  let body: Buffer;
  let contentType: string;
  if (assetPath === "fixture.svg") {
    body = Buffer.from(IMAGE_ASSET, "utf8");
    contentType = "image/svg+xml; charset=utf-8";
  } else {
    if (!/^(?:index\.html|publication\.css|fonts\/[a-z0-9-]+\/[a-z0-9-]+\.woff2)$/.test(assetPath)) return { status: 404 as const };
    const absolutePath = path.resolve(session.directory, assetPath);
    const relativePath = path.relative(session.directory, absolutePath);
    if (relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) return { status: 404 as const };
    try {
      const file = await stat(absolutePath);
      if (!file.isFile()) return { status: 404 as const };
      body = await readFile(absolutePath);
    } catch {
      return { status: 404 as const };
    }
    contentType = assetPath.endsWith(".html") ? "text/html; charset=utf-8" : assetPath.endsWith(".css") ? "text/css; charset=utf-8" : "font/woff2";
  }

  return {
    status: 200 as const,
    body,
    contentType,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin, Vary: "Origin" } : {}),
    },
  };
}

export async function closePreviewPocSession(token: string) {
  const session = sessions.get(token);
  if (!session) return;
  const owned = await requireOwnedBook(session.bookId);
  if (!owned || owned.ownerId !== session.ownerId) return;
  sessions.delete(token);
  await rm(path.dirname(session.directory), { recursive: true, force: true });
}
