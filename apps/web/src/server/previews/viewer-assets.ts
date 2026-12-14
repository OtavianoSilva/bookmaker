import { createRequire } from "node:module";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

const VIEWER_VERSION = "2.47.0";
const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".otf": "font/otf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

let cachedViewerRoot: Promise<string> | undefined;

export async function resolveVivliostyleViewerDirectory(): Promise<string> {
  if (cachedViewerRoot) return cachedViewerRoot;
  const resolvePromise = (async () => {
    const appRequire = createRequire(path.join(process.cwd(), "package.json"));
    const viewerEntry = appRequire.resolve("@vivliostyle/viewer");
    const packageRoot = path.resolve(path.dirname(viewerEntry), "../..");
    const metadata = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8")) as { version?: string };
    if (metadata.version !== VIEWER_VERSION) {
      throw new Error(`Esperada a versão ${VIEWER_VERSION} de @vivliostyle/viewer.`);
    }
    const viewerRoot = await realpath(path.join(packageRoot, "lib"));
    if (!(await stat(viewerRoot)).isDirectory()) throw new Error("Diretório do Vivliostyle Viewer inválido.");
    return viewerRoot;
  })();
  cachedViewerRoot = resolvePromise;
  void resolvePromise.catch(() => {
    if (cachedViewerRoot === resolvePromise) cachedViewerRoot = undefined;
  });
  return resolvePromise;
}

export function isAllowedViewerAsset(assetPath: string): boolean {
  const decoded = decodeAssetPath(assetPath);
  if (!decoded || decoded.startsWith("/") || decoded.includes("\\")) return false;
  const segments = decoded.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== ".." && /^[A-Za-z0-9._-]+$/.test(segment))
    && Boolean(CONTENT_TYPES[path.extname(decoded).toLowerCase()]);
}

export async function readVivliostyleViewerAsset(
  assetPath: string,
  options: { viewerDirectory?: string } = {},
): Promise<{ body: Buffer; contentType: string; isEntryDocument: boolean } | null> {
  const decoded = decodeAssetPath(assetPath);
  if (!decoded || !isAllowedViewerAsset(decoded)) return null;
  const contentType = CONTENT_TYPES[path.extname(decoded).toLowerCase()];
  if (!contentType) return null;
  try {
    const root = options.viewerDirectory ?? await resolveVivliostyleViewerDirectory();
    const candidate = path.resolve(root, ...decoded.split("/"));
    if (!isInside(root, candidate)) return null;
    const linkInfo = await lstat(candidate);
    if (!linkInfo.isFile() || linkInfo.isSymbolicLink()) return null;
    const resolved = await realpath(candidate);
    if (!isInside(root, resolved) || resolved !== candidate) return null;
    const fileInfo = await stat(resolved);
    if (!fileInfo.isFile()) return null;
    return {
      body: await readFile(resolved),
      contentType,
      isEntryDocument: decoded === "index.html",
    };
  } catch (error) {
    if (isMissingAsset(error)) return null;
    throw error;
  }
}

function decodeAssetPath(assetPath: string): string | null {
  try {
    return decodeURIComponent(assetPath);
  } catch {
    return null;
  }
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function isMissingAsset(error: unknown): boolean {
  if (!(error instanceof Error) || !("code" in error)) return false;
  return error.code === "ENOENT" || error.code === "ENOTDIR";
}
