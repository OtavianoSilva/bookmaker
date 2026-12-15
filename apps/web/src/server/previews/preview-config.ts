import os from "node:os";
import path from "node:path";

export type PreviewConfig = {
  storageRoot: string;
  ttlMs: number;
  maxSessionsPerBook: number;
  maxPackageBytes: number;
  maxTotalStorageBytes: number;
  generationTimeoutMs: number;
  cleanupIntervalMs: number;
  viewerOrigin: string;
};

function integerSetting(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  const value = raw === undefined || raw.trim() === "" ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} precisa ser um inteiro entre ${min} e ${max}.`);
  }
  return value;
}

function localViewerOrigin(): string {
  const raw = process.env.BOOKMAKER_PREVIEW_VIEWER_ORIGIN ?? "http://127.0.0.1:4173";
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("BOOKMAKER_PREVIEW_VIEWER_ORIGIN inválida."); }
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.username || url.password || url.pathname !== "/" || url.search || url.hash || url.port === "0") {
    throw new Error("BOOKMAKER_PREVIEW_VIEWER_ORIGIN deve ser uma origem HTTP local sem caminho.");
  }
  return url.origin;
}

export function getPreviewConfig(): PreviewConfig {
  return {
    storageRoot: path.resolve(/* turbopackIgnore: true */ process.env.BOOKMAKER_PREVIEW_STORAGE_DIR ?? path.join(os.tmpdir(), "bookmaker", "previews")),
    ttlMs: integerSetting("BOOKMAKER_PREVIEW_TTL_MS", 15 * 60_000, 60_000, 24 * 60 * 60_000),
    maxSessionsPerBook: integerSetting("BOOKMAKER_PREVIEW_MAX_SESSIONS_PER_BOOK", 3, 1, 100),
    maxPackageBytes: integerSetting("BOOKMAKER_PREVIEW_MAX_PACKAGE_BYTES", 100_000_000, 1_000_000, 1_000_000_000),
    maxTotalStorageBytes: integerSetting("BOOKMAKER_PREVIEW_MAX_TOTAL_STORAGE_BYTES", 1_073_741_824, 1_000_000, 10_737_418_240),
    generationTimeoutMs: integerSetting("BOOKMAKER_PREVIEW_GENERATION_TIMEOUT_MS", 60_000, 1_000, 300_000),
    cleanupIntervalMs: integerSetting("BOOKMAKER_PREVIEW_CLEANUP_INTERVAL_MS", 5 * 60_000, 10_000, 60 * 60_000),
    viewerOrigin: localViewerOrigin(),
  };
}
