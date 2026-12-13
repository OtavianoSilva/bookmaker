import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOwnedBook } from "@/server/books/access";
import { PreviewServiceError, createBookPreview } from "@/server/previews/preview-service";

export const runtime = "nodejs";

const responseHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestOrigin = new URL(request.url).origin;
  const origin = request.headers.get("origin");
  if (origin && origin !== requestOrigin) return NextResponse.json({ error: "ORIGIN_NOT_ALLOWED" }, { status: 403, headers: responseHeaders });
  const declaredLength = request.headers.get("content-length");
  const contentLength = declaredLength === null ? null : Number(declaredLength);
  if (contentLength !== null && (!Number.isSafeInteger(contentLength) || contentLength < 0)) {
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers: responseHeaders });
  }
  if (contentLength !== null && contentLength > 1_024) {
    await request.body?.cancel().catch(() => undefined);
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 413, headers: responseHeaders });
  }
  if (request.body) {
    const reader = request.body.getReader();
    let bytesRead = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesRead += value.byteLength;
        if (bytesRead > 1_024) {
          await reader.cancel().catch(() => undefined);
          return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 413, headers: responseHeaders });
        }
      }
    } finally {
      reader.releaseLock();
    }
    if (bytesRead > 0) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers: responseHeaders });
  }

  try {
    const { id } = await context.params;
    if (!id || id.length > 128) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers: responseHeaders });
    if (!await requireOwnedBook(id)) return NextResponse.json({ error: "BOOK_NOT_FOUND" }, { status: 404, headers: responseHeaders });
    const created = await createBookPreview(id);
    return NextResponse.json({
      sessionId: created.sessionId,
      documentUrl: created.documentUrl,
      expiresAt: created.expiresAt,
      revisionIdentity: created.revisionIdentity,
      contentRevisionHash: created.contentRevisionHash,
      designHash: created.designHash,
      publicationEngineVersion: created.publicationEngineVersion,
      packageHash: created.packageHash,
      packageBytes: created.packageBytes,
    }, { status: 201, headers: responseHeaders });
  } catch (error) {
    const requestId = randomUUID();
    const mapping: Record<PreviewServiceError["code"], { status: number; message: string }> = {
      BOOK_NOT_FOUND: { status: 404, message: "BOOK_NOT_FOUND" },
      PREVIEW_LIMIT: { status: 409, message: "PREVIEW_LIMIT" },
      PREVIEW_STORAGE_LIMIT: { status: 507, message: "PREVIEW_STORAGE_LIMIT" },
      PREVIEW_SESSION_NOT_FOUND: { status: 404, message: "PREVIEW_SESSION_NOT_FOUND" },
      INVALID_DOCUMENT: { status: 422, message: "INVALID_DOCUMENT" },
      ASSET_UNAVAILABLE: { status: 422, message: "ASSET_UNAVAILABLE" },
      PACKAGE_TOO_LARGE: { status: 413, message: "PACKAGE_TOO_LARGE" },
      GENERATION_TIMEOUT: { status: 504, message: "GENERATION_TIMEOUT" },
      PREVIEW_UNAVAILABLE: { status: 503, message: "PREVIEW_UNAVAILABLE" },
    };
    const mapped = error instanceof PreviewServiceError ? mapping[error.code] : mapping.PREVIEW_UNAVAILABLE;
    return NextResponse.json({ error: mapped.message, requestId }, { status: mapped.status, headers: responseHeaders });
  }
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  const sameOrigin = origin === new URL(request.url).origin;
  return new Response(null, { status: sameOrigin || !origin ? 204 : 403, headers: { ...responseHeaders, ...(sameOrigin ? { Allow: "POST, OPTIONS" } : {}) } });
}
