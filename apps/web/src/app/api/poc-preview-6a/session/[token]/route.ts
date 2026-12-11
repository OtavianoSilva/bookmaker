import { NextResponse } from "next/server";
import { requireOwnedBook } from "@/server/books/access";
import { closePreviewPocSession, getPreviewPocSessionBookId, previewPocEnabled } from "@/server/preview-poc-6a";

export async function DELETE(request: Request, context: { params: Promise<{ token: string }> }) {
  if (!previewPocEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "Origin inválida." }, { status: 403 });
  const { token } = await context.params;
  const bookId = getPreviewPocSessionBookId(token);
  if (!bookId || !await requireOwnedBook(bookId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await closePreviewPocSession(token);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
