import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readVivliostyleViewerAsset, resolveVivliostyleViewerDirectory } from "./viewer-assets";
import { getPreviewConfig } from "./preview-config";

const localOrigins = "http://127.0.0.1:* http://localhost:*";
const viewerDocumentCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${localOrigins}`,
  `font-src 'self' data: ${localOrigins}`,
  `connect-src 'self' ${localOrigins}`,
  `frame-src 'self' about: blob: ${localOrigins}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  `frame-ancestors 'self' ${localOrigins}`,
].join("; ");

let serverStartup: Promise<void> | undefined;

export function createViewerRequestHandler(viewerDirectory: string) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    const headers: Record<string, string> = {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      Vary: "Origin",
    };
    const origin = request.headers.origin;
    if (origin && isLocalHttpOrigin(origin)) headers["Access-Control-Allow-Origin"] = origin;

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { ...headers, Allow: "GET, HEAD" }).end();
      return;
    }

    const rawPath = (request.url ?? "/").split("?", 1)[0] ?? "/";
    if (!rawPath.startsWith("/") || rawPath.startsWith("//") || rawPath.includes("\\")) {
      response.writeHead(404, headers).end();
      return;
    }
    const assetPath = rawPath === "/" ? "index.html" : rawPath.slice(1);
    let asset: Awaited<ReturnType<typeof readVivliostyleViewerAsset>>;
    try {
      asset = await readVivliostyleViewerAsset(assetPath, { viewerDirectory });
    } catch (error) {
      console.error("Falha ao ler asset local do Vivliostyle Viewer:", error);
      response.writeHead(500, headers).end();
      return;
    }
    if (!asset) {
      response.writeHead(404, headers).end();
      return;
    }

    response.writeHead(200, {
      ...headers,
      "Content-Type": asset.contentType,
      "Content-Length": String(asset.body.length),
      ...(asset.isEntryDocument ? { "Content-Security-Policy": viewerDocumentCsp } : {}),
    });
    response.end(request.method === "HEAD" ? undefined : asset.body);
  };
}

export async function startVivliostyleViewerServer(): Promise<void> {
  if (serverStartup) return serverStartup;
  const startup = (async () => {
    const { viewerOrigin } = getPreviewConfig();
    const originUrl = new URL(viewerOrigin);
    const host = originUrl.hostname.replace(/^\[|\]$/g, "");
    const port = Number(originUrl.port || "80");
    const viewerDirectory = await resolveVivliostyleViewerDirectory();
    const server = createServer(createViewerRequestHandler(viewerDirectory));
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(port, host);
    });
  })();
  serverStartup = startup;
  void startup.catch(() => {
    if (serverStartup === startup) serverStartup = undefined;
  });
  return startup;
}

function isLocalHttpOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === "http:"
      && ["127.0.0.1", "localhost"].includes(url.hostname)
      && !url.username
      && !url.password
      && url.origin === origin;
  } catch {
    return false;
  }
}
