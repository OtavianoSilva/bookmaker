import { NextResponse } from "next/server";
import { requireOwnedBook } from "@/server/books/access";
import { getPreviewConfig } from "@/server/previews/preview-config";
import { getPreviewSessionBookId, readPreviewAsset } from "@/server/previews/preview-service";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ token: string; assetPath: string[] }> };

export async function GET(request: Request, context: RouteContext) {
  const config = getPreviewConfig();
  const origin = request.headers.get("origin");
  if (origin && origin !== config.viewerOrigin && origin !== new URL(request.url).origin) {
    return new Response(null, { status: 403, headers: securityHeaders(config.viewerOrigin) });
  }
  const { token, assetPath } = await context.params;
  const bookId = getPreviewSessionBookId(token);
  if (!bookId || !await requireOwnedBook(bookId)) return NextResponse.json({ error: "PREVIEW_ASSET_NOT_FOUND" }, { status: 404, headers: securityHeaders(config.viewerOrigin) });
  const result = await readPreviewAsset(token, assetPath.join("/"));
  if (!result) return NextResponse.json({ error: "PREVIEW_ASSET_NOT_FOUND" }, { status: 404, headers: securityHeaders(config.viewerOrigin) });
  return new Response(new Uint8Array(result.body), { status: 200, headers: {
    ...securityHeaders(config.viewerOrigin),
    "Content-Type": result.contentType,
    "Content-Length": String(result.body.length),
  } });
}

function securityHeaders(viewerOrigin: string): HeadersInit {
  return {
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' ${viewerOrigin}`,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Access-Control-Allow-Origin": viewerOrigin,
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cross-Origin-Resource-Policy": "cross-origin",
    Vary: "Origin",
  };
}
