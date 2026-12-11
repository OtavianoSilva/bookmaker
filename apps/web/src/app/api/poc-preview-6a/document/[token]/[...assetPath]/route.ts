import { previewPocEnabled, readPreviewPocAsset } from "@/server/preview-poc-6a";
import { getPreviewPocSessionBookId } from "@/server/preview-poc-6a";
import { requireOwnedBook } from "@/server/books/access";

type Context = { params: Promise<{ token: string; assetPath: string[] }> };

export async function GET(request: Request, context: Context) {
  if (!previewPocEnabled()) return new Response(null, { status: 404 });
  const { token, assetPath } = await context.params;
  const bookId = getPreviewPocSessionBookId(token);
  if (!bookId || !await requireOwnedBook(bookId)) return new Response(null, { status: 404 });
  const result = await readPreviewPocAsset(token, assetPath.join("/"), request.headers.get("origin"));
  if (result.status !== 200) return new Response(null, { status: result.status, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(result.body), { status: 200, headers: { "Content-Type": result.contentType, ...result.headers } });
}

export async function OPTIONS(request: Request) {
  if (!previewPocEnabled()) return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  const allowed = process.env.BOOKMAKER_PREVIEW_POC_VIEWER_ORIGIN ?? "http://127.0.0.1:4173";
  if (origin !== allowed) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "300",
    Vary: "Origin",
  } });
}
