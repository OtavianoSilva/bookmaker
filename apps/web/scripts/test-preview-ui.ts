import assert from "node:assert/strict";
import { createServer, request, type IncomingMessage } from "node:http";
import path from "node:path";
import {
  buildViewerIframeUrl,
  extractPreviewToken,
  fetchPreviewWithTimeout,
  formatPreviewCreationError,
  formatPreviewSessionError,
  formatRemainingTime,
  PreviewRequestTimeoutError,
  toPreviewSessionData,
} from "../src/app/books/[id]/preview/preview-client";
import {
  isAllowedViewerAsset,
  readVivliostyleViewerAsset,
  resolveVivliostyleViewerDirectory,
} from "../src/server/previews/viewer-assets";
import { createViewerRequestHandler } from "../src/server/previews/viewer-server";
import { getPreviewConfig } from "../src/server/previews/preview-config";
import { isRequestOriginAllowed } from "../src/server/previews/request-origin";

function rawRequest(origin: string, method: string, requestPath: string): Promise<{ status: number; body: Buffer }> {
  const url = new URL(origin);
  return new Promise((resolve, reject) => {
    const outgoing = request({
      hostname: url.hostname,
      port: url.port,
      method,
      path: requestPath,
      headers: { Origin: "http://127.0.0.1:3000" },
    }, (response: IncomingMessage) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks) }));
    });
    outgoing.on("error", reject);
    outgoing.end();
  });
}

async function main() {
  const originalViewerOrigin = process.env.BOOKMAKER_PREVIEW_VIEWER_ORIGIN;
  try {
    process.env.BOOKMAKER_PREVIEW_VIEWER_ORIGIN = "http://127.0.0.1:0";
    assert.throws(() => getPreviewConfig(), /BOOKMAKER_PREVIEW_VIEWER_ORIGIN/);
  } finally {
    if (originalViewerOrigin === undefined) delete process.env.BOOKMAKER_PREVIEW_VIEWER_ORIGIN;
    else process.env.BOOKMAKER_PREVIEW_VIEWER_ORIGIN = originalViewerOrigin;
  }

  const sameLoopbackRequest = new Request("http://next-internal/api/previews", {
    headers: { Origin: "http://127.0.0.1:3000", Host: "127.0.0.1:3000" },
  });
  assert.equal(isRequestOriginAllowed(sameLoopbackRequest), true);
  const foreignRequest = new Request("http://next-internal/api/previews", {
    headers: { Origin: "http://evil.invalid", Host: "127.0.0.1:3000" },
  });
  assert.equal(isRequestOriginAllowed(foreignRequest), false);

  const viewerDir = await resolveVivliostyleViewerDirectory();
  assert.ok(viewerDir.endsWith(path.join("viewer", "lib")));
  assert.equal(isAllowedViewerAsset("index.html"), true);
  assert.equal(isAllowedViewerAsset("js/vivliostyle-viewer.js"), true);
  assert.equal(isAllowedViewerAsset("css/vivliostyle-viewer.css"), true);
  assert.equal(isAllowedViewerAsset("fonts/fa-solid-900.woff2"), true);
  assert.equal(isAllowedViewerAsset("../package.json"), false);
  assert.equal(isAllowedViewerAsset("js/vivliostyle-viewer.js.map"), false);

  const entryAsset = await readVivliostyleViewerAsset("index.html");
  assert.ok(entryAsset);
  assert.equal(entryAsset.isEntryDocument, true);
  assert.equal(entryAsset.contentType, "text/html; charset=utf-8");
  assert.ok(entryAsset.body.toString("utf8").includes("Vivliostyle Viewer"));
  const scriptAsset = await readVivliostyleViewerAsset("js/vivliostyle-viewer.js");
  assert.ok(scriptAsset);
  assert.equal(scriptAsset.contentType, "text/javascript; charset=utf-8");
  assert.ok(scriptAsset.body.length > 0);
  assert.equal(await readVivliostyleViewerAsset("../package.json"), null);
  assert.equal(await readVivliostyleViewerAsset("css/../index.html"), null);

  const server = createServer(createViewerRequestHandler(viewerDir));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const viewerOrigin = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${viewerOrigin}/`, { headers: { Origin: "http://127.0.0.1:3000" } });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Vivliostyle Viewer/);
    assert.equal(response.headers.get("access-control-allow-origin"), "http://127.0.0.1:3000");
    assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'self'/);
    const headResponse = await fetch(`${viewerOrigin}/js/vivliostyle-viewer.js`, { method: "HEAD" });
    assert.equal(headResponse.status, 200);
    assert.equal(await headResponse.text(), "");
    assert.equal((await rawRequest(viewerOrigin, "POST", "/")).status, 405);
    assert.equal((await rawRequest(viewerOrigin, "GET", "/%2e%2e/package.json")).status, 404);
    assert.equal((await rawRequest(viewerOrigin, "GET", "/js/vivliostyle-viewer.js.map")).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  process.stdout.write("✓ servidor estático restringe métodos, origens e caminhos\n");

  const token = "a".repeat(43);
  const documentUrl = `/api/previews/${token}/document/index.html`;
  assert.equal(extractPreviewToken(documentUrl), token);
  assert.equal(extractPreviewToken("/api/previews/../document/index.html"), null);
  assert.equal(extractPreviewToken("https://evil.invalid/api/previews/abc/document/index.html"), null);
  assert.equal(
    buildViewerIframeUrl("http://127.0.0.1:4173", "http://127.0.0.1:3000", documentUrl),
    `http://127.0.0.1:4173/#src=http://127.0.0.1:3000${documentUrl}&bookMode=false&renderAllPages=true&spread=false&zoom=1`,
  );
  assert.ok(buildViewerIframeUrl("http://127.0.0.1:4173", "http://127.0.0.1:3000", documentUrl, 0.75).endsWith("&zoom=0.75"));
  assert.throws(() => buildViewerIframeUrl("http://127.0.0.1:3000", "http://127.0.0.1:3000", "/api/other/index.html"));

  const session = toPreviewSessionData({
    sessionId: "session-1",
    documentUrl,
    expiresAt: "2026-12-14T22:00:00.000Z",
    revisionIdentity: "rev-1",
    contentRevisionHash: "content-1",
    designHash: "design-1",
    publicationEngineVersion: "0.1.0",
    packageHash: "package-1",
    packageBytes: 1024,
  });
  assert.ok(session);
  assert.equal(session.token, token);
  assert.equal(session.expiresAtMs, Date.parse("2026-12-14T22:00:00.000Z"));
  assert.equal(formatPreviewCreationError(409, "PREVIEW_LIMIT").includes("limite"), true);
  assert.equal(formatPreviewCreationError(422, "ASSET_UNAVAILABLE").includes("Imagens remotas"), true);
  assert.equal(formatPreviewCreationError(503, "PREVIEW_UNAVAILABLE", "req-123").includes("req-123"), true);
  assert.equal(formatPreviewSessionError(404, "PREVIEW_SESSION_NOT_FOUND").expiredOrMissing, true);
  assert.equal(formatPreviewSessionError(503, "PREVIEW_UNAVAILABLE").expiredOrMissing, false);
  assert.equal(formatRemainingTime(125_000, 0).label, "02:05");
  assert.equal(formatRemainingTime(1_000, 1_000).expired, true);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  })) as typeof fetch;
  try {
    await assert.rejects(fetchPreviewWithTimeout("http://127.0.0.1/", {}, 5), PreviewRequestTimeoutError);
  } finally {
    globalThis.fetch = originalFetch;
  }
  process.stdout.write("✓ contratos, erros, expiração e timeout do cliente de prévia\n");
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
