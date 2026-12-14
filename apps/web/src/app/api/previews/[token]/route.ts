import { NextResponse } from "next/server";
import { requireOwnedBook } from "@/server/books/access";
import { requestHasBody } from "@/server/previews/preview-http";
import { getPreviewSessionBookId, PreviewServiceError, revokeBookPreview } from "@/server/previews/preview-service";
import { isRequestOriginAllowed } from "@/server/previews/request-origin";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

export async function DELETE(request: Request, context: { params: Promise<{ token: string }> }) {
  if (!isRequestOriginAllowed(request)) return NextResponse.json({ error: "ORIGIN_NOT_ALLOWED" }, { status: 403, headers });
  if (await requestHasBody(request)) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
  try {
    const { token } = await context.params;
    const bookId = getPreviewSessionBookId(token);
    if (!bookId || !await requireOwnedBook(bookId)) return NextResponse.json({ error: "PREVIEW_SESSION_NOT_FOUND" }, { status: 404, headers });
    await revokeBookPreview(token);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    const status = error instanceof PreviewServiceError && error.code === "PREVIEW_SESSION_NOT_FOUND" ? 404 : 503;
    const code = status === 404 ? "PREVIEW_SESSION_NOT_FOUND" : "PREVIEW_UNAVAILABLE";
    return NextResponse.json({ error: code }, { status, headers });
  }
}
