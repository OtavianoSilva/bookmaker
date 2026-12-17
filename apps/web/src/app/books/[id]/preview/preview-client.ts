export type PreviewCreatedResponse = {
  sessionId: string;
  documentUrl: string;
  expiresAt: string;
  revisionIdentity: string;
  contentRevisionHash: string;
  designHash: string;
  publicationEngineVersion: string;
  packageHash: string;
  packageBytes: number;
};

export type PreviewRenewedResponse = {
  sessionId: string;
  documentUrl: string;
  expiresAt: string;
  revisionIdentity: string;
  packageHash: string;
  packageBytes: number;
};

export type PreviewSessionData = {
  sessionId: string;
  token: string;
  documentUrl: string;
  expiresAt: string;
  expiresAtMs: number;
  revisionIdentity: string;
  packageHash: string;
  packageBytes: number;
};

const DOCUMENT_URL_PATTERN = /^\/api\/previews\/([A-Za-z0-9_-]{43})\/document\/index\.html$/;

export class PreviewRequestTimeoutError extends Error {
  constructor() {
    super("A requisição de prévia excedeu o tempo limite.");
    this.name = "PreviewRequestTimeoutError";
  }
}

export function fetchPreviewWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response>;
export function fetchPreviewWithTimeout<T>(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  consumeResponse: (response: Response) => Promise<T>,
): Promise<T>;
export async function fetchPreviewWithTimeout<T>(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  consumeResponse?: (response: Response) => Promise<T>,
): Promise<Response | T> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    return consumeResponse ? await consumeResponse(response) : response;
  } catch (error) {
    if (timedOut) throw new PreviewRequestTimeoutError();
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function extractPreviewToken(documentUrl: string): string | null {
  const match = DOCUMENT_URL_PATTERN.exec(documentUrl);
  return match?.[1] ?? null;
}

export function buildViewerIframeUrl(viewerOrigin: string, appOrigin: string, documentUrl: string, zoom = 1): string {
  const token = extractPreviewToken(documentUrl);
  if (!token) throw new Error("URL de documento de prévia inválida.");
  const normalizedViewerOrigin = new URL(viewerOrigin).origin;
  const normalizedAppOrigin = new URL(appOrigin).origin;
  const absoluteDocumentUrl = new URL(documentUrl, normalizedAppOrigin);
  if (absoluteDocumentUrl.origin !== normalizedAppOrigin || extractPreviewToken(absoluteDocumentUrl.pathname) !== token) {
    throw new Error("URL de documento de prévia inválida.");
  }
  return `${normalizedViewerOrigin}/#src=${absoluteDocumentUrl.href}&bookMode=false&renderAllPages=true&spread=false&zoom=${zoom}`;
}

export function toPreviewSessionData(payload: PreviewCreatedResponse | PreviewRenewedResponse): PreviewSessionData | null {
  const token = extractPreviewToken(payload.documentUrl);
  const expiresAtMs = Date.parse(payload.expiresAt);
  if (!token || !Number.isFinite(expiresAtMs)) return null;
  return {
    sessionId: payload.sessionId,
    token,
    documentUrl: payload.documentUrl,
    expiresAt: payload.expiresAt,
    expiresAtMs,
    revisionIdentity: payload.revisionIdentity,
    packageHash: payload.packageHash,
    packageBytes: payload.packageBytes,
  };
}

export function formatPreviewCreationError(status: number, code?: string, requestId?: string): string {
  const messages: Record<string, string> = {
    BOOK_NOT_FOUND: "Livro não encontrado ou sem permissão para prévia.",
    PREVIEW_LIMIT: "Este livro atingiu o limite de sessões de prévia simultâneas. Encerre uma sessão aberta ou aguarde a expiração.",
    PREVIEW_STORAGE_LIMIT: "O armazenamento temporário de prévias atingiu o limite. Tente novamente mais tarde.",
    PACKAGE_TOO_LARGE: "O pacote da publicação excede o limite de tamanho permitido para prévia.",
    INVALID_DOCUMENT: "O manuscrito ou o design salvo possui dados inválidos para publicação.",
    ASSET_UNAVAILABLE: "Imagens remotas não são carregadas na prévia. Remova imagens externas até existir armazenamento local de mídia.",
    GENERATION_TIMEOUT: "A geração da prévia excedeu o tempo limite. Tente novamente.",
    PREVIEW_UNAVAILABLE: "O serviço de prévia está indisponível no momento.",
    ORIGIN_NOT_ALLOWED: "Origem da requisição não permitida.",
    INVALID_REQUEST: "Requisição de prévia inválida.",
  };
  let base = (code && messages[code]) ?? "";
  if (!base) {
    if (status === 404) base = messages.BOOK_NOT_FOUND!;
    else if (status === 409) base = messages.PREVIEW_LIMIT!;
    else if (status === 413) base = messages.PACKAGE_TOO_LARGE!;
    else if (status === 422) base = messages.INVALID_DOCUMENT!;
    else if (status === 504) base = messages.GENERATION_TIMEOUT!;
    else if (status === 507) base = messages.PREVIEW_STORAGE_LIMIT!;
    else base = "Não foi possível abrir a sessão de prévia.";
  }
  return requestId ? `${base} (código ${requestId})` : base;
}

export function formatPreviewSessionError(status: number, code?: string): { expiredOrMissing: boolean; message: string } {
  if (status === 404 || code === "PREVIEW_SESSION_NOT_FOUND") {
    return {
      expiredOrMissing: true,
      message: "A sessão de prévia expirou ou foi encerrada no servidor. Abra uma nova sessão.",
    };
  }
  if (status === 403 || code === "ORIGIN_NOT_ALLOWED") {
    return { expiredOrMissing: false, message: "Origem da requisição não permitida." };
  }
  return { expiredOrMissing: false, message: "Não foi possível atualizar a sessão de prévia. Tente novamente." };
}

export function formatRemainingTime(expiresAtMs: number, nowMs: number): { expired: boolean; remainingMs: number; label: string } {
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  if (remainingMs <= 0) return { expired: true, remainingMs: 0, label: "Expirada" };
  const totalSeconds = Math.ceil(remainingMs / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  const label = hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
  return { expired: false, remainingMs, label };
}
