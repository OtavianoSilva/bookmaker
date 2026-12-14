import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  classifyVisualMetrics,
  type FidelityChapterFolio,
  type FidelityObservation,
  type FidelityTocEntry,
  type VisualDiagnosticClassification,
  type VisualPageMetrics,
} from "../src/fidelity";
import { PUBLICATION_ENGINE_VERSION } from "../src/index";
import { VIVLIOSTYLE_VERSION } from "../src/vivliostyle-runner";

export type FidelityEnvironment = {
  engineDirectory: string;
  repoDirectory: string;
  chromium: typeof import("playwright").chromium;
  browserPath: string;
  cliDirectory: string;
  cliPath: string;
  pdfjsDirectory: string;
  viewerDirectory: string;
  versions: Record<string, string>;
};

export type ViewerCaptureResult = {
  observation: Pick<FidelityObservation, "pages" | "loadedFonts" | "loadedImages" | "tocEntries" | "chapterFolios">;
  pagePositions: Array<{
    pageNumber: number;
    boundsCssPx: { x: number; y: number; width: number; height: number };
    textElements: unknown[];
    elementsAtCenter: unknown[];
  }>;
  pageCaptures: Array<{ pageNumber: number; dataUrl: string }>;
  viewportPage1Buffer: Buffer;
  viewerUi: Record<string, unknown>;
  viewerResourceEvidence: Record<string, unknown>;
  publicationResponses: Array<{ url: string; status: number }>;
  failedLocalResponses: Array<{ url: string; status: number }>;
  browserErrors: string[];
  externalRequests: string[];
};

export type PdfRasterPage = {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
};

export type VisualPageComparison = VisualPageMetrics & {
  pageNumber: number;
  dimensions: { width: number; height: number };
  diffDataUrl: string;
  classification: VisualDiagnosticClassification;
  threshold: string;
};

export async function resolveFidelityEnvironment(): Promise<FidelityEnvironment> {
  const engineDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repoDirectory = path.resolve(engineDirectory, "../..");
  const require = createRequire(path.join(repoDirectory, "apps/web/package.json"));
  const { chromium } = require("playwright") as typeof import("playwright");
  const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? process.env.BOOKMAKER_BROWSER_PATH ?? chromium.executablePath();
  const cliDirectory = path.join(repoDirectory, "node_modules", "@vivliostyle", "cli");
  const pdfjsDirectory = path.join(engineDirectory, "node_modules", "pdfjs-dist");
  const [cliMetadata, rootMetadata, pdfjsMetadata] = await Promise.all([
    readFile(path.join(cliDirectory, "package.json"), "utf8").then((raw) => JSON.parse(raw) as {
      version: string; dependencies: Record<string, string>; bin: string | Record<string, string>;
    }),
    readFile(path.join(repoDirectory, "package.json"), "utf8").then((raw) => JSON.parse(raw) as { packageManager: string }),
    readFile(path.join(pdfjsDirectory, "package.json"), "utf8").then((raw) => JSON.parse(raw) as { version: string }),
  ]);
  assert.equal(cliMetadata.version, VIVLIOSTYLE_VERSION);
  const viewerVersion = cliMetadata.dependencies["@vivliostyle/viewer"];
  assert.ok(viewerVersion, "CLI precisa fixar a versão do Viewer");
  const viewerPackageDirectory = path.join(repoDirectory, "node_modules", ".pnpm", `@vivliostyle+viewer@${viewerVersion}`, "node_modules", "@vivliostyle", "viewer");
  const viewerDirectory = path.join(viewerPackageDirectory, "lib");
  const coreMetadata = JSON.parse(await readFile(path.resolve(viewerPackageDirectory, "../core/package.json"), "utf8")) as { version: string };
  const cliBin = typeof cliMetadata.bin === "string" ? cliMetadata.bin : cliMetadata.bin.vivliostyle;
  assert.ok(cliBin);
  return {
    engineDirectory,
    repoDirectory,
    chromium,
    browserPath,
    cliDirectory,
    cliPath: path.resolve(cliDirectory, cliBin),
    pdfjsDirectory,
    viewerDirectory,
    versions: {
      engine: PUBLICATION_ENGINE_VERSION,
      viewer: viewerVersion,
      core: coreMetadata.version,
      cli: cliMetadata.version,
      pdfjs: pdfjsMetadata.version,
      node: process.version,
      pnpm: rootMetadata.packageManager,
    },
  };
}

export function startFidelityAssetServer(
  env: FidelityEnvironment,
  resolvePublicationDirectory: (publicationKey: string) => string | undefined,
  resolvePdfPath: (publicationKey: string) => string | undefined,
): Promise<{ server: ReturnType<typeof createServer>; origin: string }> {
  const server = createServer((request, response) => {
    void serveLocalAsset(request, response, env, resolvePublicationDirectory, resolvePdfPath);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address !== "object") {
        reject(new Error("Servidor de fidelidade não expôs endereço local."));
        return;
      }
      resolve({ server, origin: `http://127.0.0.1:${address.port}` });
    });
  });
}

async function serveLocalAsset(
  request: IncomingMessage,
  response: ServerResponse,
  env: FidelityEnvironment,
  resolvePublicationDirectory: (publicationKey: string) => string | undefined,
  resolvePdfPath: (publicationKey: string) => string | undefined,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
    if (pathname === "/pdf-raster.html") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end("<!doctype html><meta charset=utf-8><title>PDF rasterizer</title>");
      return;
    }
    if (pathname.startsWith("/pdf/")) {
      const key = pathname.slice("/pdf/".length).replace(/\.pdf$/u, "");
      const pdfPath = resolvePdfPath(key);
      if (!pdfPath) { response.writeHead(404).end(); return; }
      response.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": "inline; filename=book.pdf", "Cache-Control": "no-store" });
      response.end(request.method === "HEAD" ? undefined : await readFile(pdfPath));
      return;
    }
    let root = env.viewerDirectory;
    let relative = pathname === "/" ? "index.html" : pathname.slice(1);
    if (pathname.startsWith("/pdfjs/")) {
      root = env.pdfjsDirectory;
      relative = pathname.slice("/pdfjs/".length);
    } else if (pathname.startsWith("/publications/")) {
      const rest = pathname.slice("/publications/".length);
      const slash = rest.indexOf("/");
      if (slash <= 0) { response.writeHead(404).end(); return; }
      const pubKey = rest.slice(0, slash);
      const pubDir = resolvePublicationDirectory(pubKey);
      if (!pubDir) { response.writeHead(404).end(); return; }
      root = pubDir;
      relative = rest.slice(slash + 1);
    }
    const absolute = path.resolve(root, relative);
    const fromRoot = path.relative(root, absolute);
    if (!relative || fromRoot.startsWith(`..${path.sep}`) || path.isAbsolute(fromRoot)) {
      response.writeHead(404).end();
      return;
    }
    const info = await stat(absolute);
    if (!info.isFile()) {
      response.writeHead(404).end();
      return;
    }
    const body = await readFile(absolute);
    const extension = path.extname(absolute).toLowerCase();
    const type = ({
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".mjs": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".woff2": "font/woff2",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".json": "application/json",
      ".bcmap": "application/octet-stream",
      ".wasm": "application/wasm",
    } as Record<string, string>)[extension] ?? "application/octet-stream";
    response.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404).end();
  }
}

export async function captureViewer(input: {
  browser: Awaited<ReturnType<FidelityEnvironment["chromium"]["launch"]>>;
  origin: string;
  publicationKey: string;
  viewport: { width: number; height: number };
}): Promise<ViewerCaptureResult> {
  const { browser, origin, publicationKey, viewport } = input;
  const originUrl = new URL(origin);
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const browserErrors: string[] = [];
  const externalRequests: string[] = [];
  const failedLocalResponses: Array<{ url: string; status: number }> = [];
  const publicationResponses: Array<{ url: string; status: number }> = [];
  try {
    const page = await context.newPage();
    page.on("console", (message) => { if (message.type() === "error") browserErrors.push(message.text()); });
    page.on("pageerror", (error) => browserErrors.push(error.message));
    page.on("response", (response) => {
      if (response.status() >= 400) failedLocalResponses.push({ url: response.url(), status: response.status() });
      if (response.url().includes(`/publications/${publicationKey}/`)) {
        publicationResponses.push({ url: new URL(response.url()).pathname, status: response.status() });
      }
    });
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.hostname !== originUrl.hostname || url.port !== originUrl.port) externalRequests.push(request.url());
    });
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== originUrl.hostname || url.port !== originUrl.port) {
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });

    const viewerUrl = `${origin}/#src=${origin}/publications/${publicationKey}/index.html&bookMode=false&renderAllPages=true&spread=false`;
    await page.goto(viewerUrl, { waitUntil: "domcontentloaded" });
    await page.locator("#vivliostyle-total-pages").waitFor({ state: "visible", timeout: 60_000 });
    try {
      await page.waitForFunction(() => Number(document.querySelector<HTMLInputElement>("#vivliostyle-page-slider")?.max ?? 0) > 0, undefined, { timeout: 90_000 });
    } catch {
      const diagnostic = await page.evaluate(() => ({
        text: document.body.innerText.slice(0, 1200),
        slider: document.querySelector<HTMLInputElement>("#vivliostyle-page-slider")?.outerHTML,
        viewport: document.querySelector("#vivliostyle-viewer-viewport")?.innerHTML.slice(0, 1200),
        frames: [...document.querySelectorAll("iframe")].map((frame) => frame.src),
      }));
      throw new Error(`Viewer não paginou a publicação; diagnostic=${JSON.stringify(diagnostic)} errors=${JSON.stringify(browserErrors)} failed=${JSON.stringify(failedLocalResponses)}`);
    }
    await page.locator("#vivliostyle-loading-overlay").waitFor({ state: "hidden", timeout: 90_000 });
    await page.locator("#vivliostyle-menu-item_move-first").click();
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>("#vivliostyle-page-number")?.value === "1");
    await page.evaluate(async () => {
      await document.fonts.ready;
      const images = [...document.querySelectorAll<HTMLImageElement>("[data-vivliostyle-page-container] img")];
      await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });

    const pageMetrics: FidelityObservation["pages"] = [];
    const pagePositions: ViewerCaptureResult["pagePositions"] = [];
    const pageCaptures: ViewerCaptureResult["pageCaptures"] = [];
    const tocEntries: FidelityTocEntry[] = [];
    const chapterFolios: FidelityChapterFolio[] = [];
    let viewportPage1Buffer = Buffer.alloc(0);
    let currentPageNumber = 1;

    for (let navigationStep = 0; navigationStep < 1000; navigationStep++) {
      const pageIndex = currentPageNumber - 1;
      const pageResult = await page.evaluate((physicalPageIndex) => {
        const pageElements = [...document.querySelectorAll<HTMLElement>("#vivliostyle-viewer-viewport [data-vivliostyle-page-container]")];
        const element = pageElements.find((candidate) => candidate.getAttribute("data-vivliostyle-page-index") === String(physicalPageIndex)
          && getComputedStyle(candidate).visibility === "visible");
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const cssWidth = element.offsetWidth;
        const cssHeight = element.offsetHeight;
        const textElements = [...element.querySelectorAll<HTMLElement>("p,h1,h2,h3,li,nav,header,footer")].map((item) => {
          const box = item.getBoundingClientRect();
          return { tag: item.tagName.toLowerCase(), text: item.innerText, x: box.x - rect.x, y: box.y - rect.y, width: box.width, height: box.height };
        });
        const tocItems = [...element.querySelectorAll<HTMLElement>("#table-of-contents ol li")].map((item) => {
          const link = item.querySelector<HTMLAnchorElement>("a");
          const rawLine = item.innerText.trim();
          const pageMatch = rawLine.match(/(\d+)\s*$/u);
          const rawTitle = (link?.textContent ?? rawLine).replace(/(?:\.\s*){3,}\s*\d*\s*$/u, "").trim();
          return {
            title: rawTitle,
            page: pageMatch ? Number(pageMatch[1]) : NaN,
          };
        }).filter((entry) => entry.title && Number.isSafeInteger(entry.page) && entry.page > 0);

        const chapterHeading = element.querySelector<HTMLElement>("section.book-section.chapter header h1");
        const lines = element.innerText.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
        const lastLine = lines.at(-1) ?? "";
        const printedFolio = /^\d+$/u.test(lastLine) ? Number(lastLine) : NaN;

        return {
          page: {
            widthMm: cssWidth * 25.4 / 96,
            heightMm: cssHeight * 25.4 / 96,
            text: element.innerText,
          },
          boundsCssPx: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          textElements,
          tocItems,
          chapterOpening: chapterHeading ? {
            title: (chapterHeading.textContent ?? "").trim(),
            physicalPage: physicalPageIndex + 1,
            printedPage: printedFolio,
          } : null,
          elementsAtCenter: document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).slice(0, 6).map((item) => {
            const itemRect = item.getBoundingClientRect();
            return {
              tag: item.tagName.toLowerCase(),
              id: item.id,
              className: typeof item.className === "string" ? item.className.slice(0, 120) : "",
              background: getComputedStyle(item).backgroundColor,
              x: itemRect.x,
              y: itemRect.y,
              width: itemRect.width,
              height: itemRect.height,
            };
          }),
        };
      }, pageIndex);
      assert.ok(pageResult, `Viewer não materializou a página física ${currentPageNumber}`);
      pageMetrics.push(pageResult.page);
      pagePositions.push({
        pageNumber: currentPageNumber,
        boundsCssPx: pageResult.boundsCssPx,
        textElements: pageResult.textElements,
        elementsAtCenter: pageResult.elementsAtCenter,
      });
      if (pageResult.tocItems.length > 0 && tocEntries.length === 0) tocEntries.push(...pageResult.tocItems);
      if (pageResult.chapterOpening && Number.isSafeInteger(pageResult.chapterOpening.printedPage)) {
        chapterFolios.push(pageResult.chapterOpening);
      }
      if (currentPageNumber === 1) viewportPage1Buffer = await page.screenshot();
      assert.ok(
        pageResult.boundsCssPx.y >= 0 && pageResult.boundsCssPx.y + pageResult.boundsCssPx.height <= viewport.height,
        `página ${currentPageNumber} excede o viewport configurado para screenshot: ${JSON.stringify(pageResult.boundsCssPx)}`,
      );
      const screenshotBytes = await page.screenshot({ clip: pageResult.boundsCssPx });
      pageCaptures.push({ pageNumber: currentPageNumber, dataUrl: `data:image/png;base64,${screenshotBytes.toString("base64")}` });
      const isLastPage = (await page.locator("#vivliostyle-page-navigation-right").getAttribute("aria-disabled")) === "true";
      if (isLastPage) break;
      assert.ok(navigationStep < 999, "Viewer ultrapassou o limite seguro de navegação sem alcançar o fim da publicação");
      await page.locator("#vivliostyle-page-navigation-right").click();
      await page.waitForFunction((previousPage) => {
        const current = Number(document.querySelector<HTMLInputElement>("#vivliostyle-page-number")?.value);
        return Number.isSafeInteger(current) && current > previousPage;
      }, currentPageNumber);
      currentPageNumber = Number(await page.locator("#vivliostyle-page-number").inputValue());
    }

    const viewerUi = await page.evaluate(() => ({
      totalText: document.querySelector("#vivliostyle-total-pages")?.textContent?.trim() ?? "",
      totalHtml: document.querySelector("#vivliostyle-total-pages")?.outerHTML ?? "",
      sliderMax: Number(document.querySelector<HTMLInputElement>("#vivliostyle-page-slider")?.max ?? 0),
      pageNumber: document.querySelector<HTMLInputElement>("#vivliostyle-page-number")?.value ?? "",
      pageNumberParent: document.querySelector("#vivliostyle-page-number")?.parentElement?.outerHTML ?? "",
    }));
    const resources = await page.evaluate(async () => {
      await document.fonts.ready;
      const pageRoots = [...document.querySelectorAll<HTMLElement>("[data-vivliostyle-page-container]")];
      const imageElements = pageRoots.flatMap((root) => [...root.querySelectorAll<HTMLImageElement>("img")]);
      await Promise.all(imageElements.map((image) => image.decode().catch(() => undefined)));
      const imageMetrics = imageElements.map((image) => {
        let src = "";
        try { src = new URL(image.src, window.location.href).pathname; } catch { /* referência inválida não conta como recurso carregado */ }
        return { complete: image.complete, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, src };
      });
      const loadedImages = imageMetrics.filter((image) => image.complete && image.naturalWidth > 0)
        .map((image) => image.src.split("/").at(-1) ?? "");
      const loadedFaces = [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family.replace(/["']/g, "").trim());
      const loadedFonts = new Set<string>();
      const publicationRoot = pageRoots[0]?.querySelector<HTMLElement>(".book-publication");
      const declaredFamily = publicationRoot ? getComputedStyle(publicationRoot).getPropertyValue("--book-font-family").split(",", 1)[0]?.replace(/["']/g, "").trim() : undefined;
      for (const element of pageRoots.flatMap((root) => [...root.querySelectorAll<HTMLElement>("p,h1,h2,h3,li")])) {
        const style = getComputedStyle(element);
        const familyCandidates = style.fontFamily.split(",").map((family) => family.replace(/["']/g, "").trim());
        const loadedAlias = familyCandidates.find((family) => loadedFaces.some((face) => face.toLowerCase() === family.toLowerCase()));
        if (loadedAlias) loadedFonts.add(declaredFamily && /^Fnt_\d+$/u.test(loadedAlias) ? declaredFamily : loadedAlias);
      }
      return { imageMetrics, loadedImages, loadedFaces, loadedFonts: [...loadedFonts] };
    });

    assert.ok(pageMetrics.length > 0, `Viewer não apresentou páginas: ${JSON.stringify(viewerUi)}`);
    assert.deepEqual(externalRequests, [], `requisitou serviço externo: ${externalRequests.join(", ")}`);
    assert.deepEqual(browserErrors, [], `Viewer emitiu erro: ${browserErrors.join(" | ")}`);

    return {
      observation: {
        pages: pageMetrics,
        loadedFonts: resources.loadedFonts,
        loadedImages: resources.loadedImages,
        tocEntries,
        chapterFolios,
      },
      pagePositions,
      pageCaptures,
      viewportPage1Buffer,
      viewerUi,
      viewerResourceEvidence: resources,
      publicationResponses,
      failedLocalResponses,
      browserErrors,
      externalRequests,
    };
  } finally {
    await context.close();
  }
}

export async function capturePdfObservation(
  bytes: Uint8Array,
  widthMm: number,
  heightMm: number,
  expectedFontFamily: string,
  expectedImageName: string,
): Promise<Pick<FidelityObservation, "pages" | "loadedFonts" | "loadedImages">> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  try {
    const document = await loading.promise;
    const fonts = new Set<string>();
    const embeddedFontNames = [...Buffer.from(bytes).toString("latin1").matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_-]+)/gu)].map((match) => match[1]!);
    const familyNeedle = expectedFontFamily.replace(/[^a-z0-9]/giu, "").toLowerCase();
    if (embeddedFontNames.some((name) => name.replace(/^[A-Z]{6}\+/u, "").replace(/[^a-z0-9]/giu, "").toLowerCase().includes(familyNeedle))) {
      fonts.add(expectedFontFamily);
    }
    const images = new Set<string>();
    const operationNames = new Set<string>();
    const pages: FidelityObservation["pages"] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const [x0, y0, x1, y1] = page.view;
      const text = await page.getTextContent();
      const items = text.items.flatMap((item) => ("str" in item && "fontName" in item ? [item] : []));
      for (const item of items) {
        const family = text.styles[item.fontName]?.fontFamily?.split(",", 1)[0]?.replace(/["']/g, "").trim();
        if (family && family.toLowerCase() !== "sans-serif" && family.toLowerCase() !== "serif") fonts.add(family);
      }
      const operators = await page.getOperatorList();
      for (const operator of new Set(operators.fnArray)) {
        operationNames.add(Object.entries(pdfjs.OPS).find(([, value]) => value === operator)?.[0] ?? `unknown:${operator}`);
      }
      const imageOperatorIds = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject].filter(Number.isInteger));
      if (operators.fnArray.some((operator) => imageOperatorIds.has(operator))) images.add(expectedImageName);

      const readingOrder = [...items].sort((left, right) => {
        const verticalDifference = right.transform[5]! - left.transform[5]!;
        const sameTextLineTolerance = Math.max(1.5, Math.min(left.height, right.height) * 0.55);
        return Math.abs(verticalDifference) > sameTextLineTolerance ? verticalDifference : left.transform[4]! - right.transform[4]!;
      });
      for (const initial of [...readingOrder]) {
        const lineHeight = Math.min(...items.filter((item) => item.str.trim() && item.height > 0).map((item) => item.height));
        if (!/^\p{Lu}$/u.test(initial.str) || initial.height <= lineHeight * 1.8) continue;
        const initialIndex = readingOrder.indexOf(initial);
        const followingIndex = readingOrder.findIndex((item) => item !== initial
          && item.str.trim().length > 1
          && item.transform[4]! >= initial.transform[4]! + initial.width * 0.8
          && Math.abs(item.transform[5]! - initial.transform[5]!) <= initial.height);
        if (followingIndex < 0 || followingIndex === initialIndex + 1) continue;
        readingOrder.splice(initialIndex, 1);
        const adjustedFollowingIndex = readingOrder.indexOf(readingOrder.find((item) => item.str.trim().length > 1
          && item.transform[4]! >= initial.transform[4]! + initial.width * 0.8
          && Math.abs(item.transform[5]! - initial.transform[5]!) <= initial.height)!);
        readingOrder.splice(adjustedFollowingIndex, 0, initial);
      }
      pages.push({
        widthMm: (x1! - x0!) * page.userUnit * 25.4 / 72,
        heightMm: (y1! - y0!) * page.userUnit * 25.4 / 72,
        text: readingOrder.map(({ str }) => str).join(" "),
      });
    }
    assert.ok(pages.every((page) => Math.abs(page.widthMm - widthMm) <= 0.5 && Math.abs(page.heightMm - heightMm) <= 0.5));
    assert.ok(fonts.size > 0, "PDF.js deve observar as fontes efetivamente referenciadas pelos itens de texto");
    if (!images.has(expectedImageName)) process.stderr.write(`PDF_OPERATOR_DEBUG=${JSON.stringify([...operationNames])}\n`);
    assert.ok(images.has(expectedImageName), "PDF.js não encontrou operador de pintura raster/vetorial correspondente à ilustração no PDF real");
    return { pages, loadedFonts: [...fonts], loadedImages: [...images] };
  } finally {
    await loading.destroy();
  }
}

export async function rasterizePdfPages(input: {
  browser: Awaited<ReturnType<FidelityEnvironment["chromium"]["launch"]>>;
  origin: string;
  publicationKey: string;
  targetWidth: number;
  viewport: { width: number; height: number };
}): Promise<PdfRasterPage[]> {
  const { browser, origin, publicationKey, targetWidth, viewport } = input;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/pdf-raster.html`, { waitUntil: "domcontentloaded" });
    return await page.evaluate(async ({ pdfUrl, workerUrl, widthTarget }) => {
      const pdfjs = await import("/pdfjs/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const loadingTask = pdfjs.getDocument({ url: pdfUrl });
      const pdfDocument = await loadingTask.promise;
      const pages: Array<{ pageNumber: number; width: number; height: number; dataUrl: string }> = [];
      for (let number = 1; number <= pdfDocument.numPages; number++) {
        const pdfPage = await pdfDocument.getPage(number);
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const pageViewport = pdfPage.getViewport({ scale: widthTarget / baseViewport.width });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.ceil(pageViewport.width);
        canvas.height = Math.ceil(pageViewport.height);
        const canvasContext = canvas.getContext("2d");
        if (!canvasContext) throw new Error("Canvas 2D indisponível para rasterizar a página do PDF.");
        canvasContext.fillStyle = "#ffffff";
        canvasContext.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvasContext, viewport: pageViewport }).promise;
        pages.push({ pageNumber: number, width: canvas.width, height: canvas.height, dataUrl: canvas.toDataURL("image/png") });
      }
      await loadingTask.destroy();
      return pages;
    }, {
      pdfUrl: `${origin}/pdf/${publicationKey}.pdf`,
      workerUrl: `${origin}/pdfjs/legacy/build/pdf.worker.mjs`,
      widthTarget: targetWidth,
    });
  } finally {
    await context.close();
  }
}

export async function compareVisualPages(input: {
  browser: Awaited<ReturnType<FidelityEnvironment["chromium"]["launch"]>>;
  origin: string;
  leftPages: Array<{ pageNumber: number; dataUrl: string }>;
  rightPages: Array<{ pageNumber: number; dataUrl: string }>;
  viewport: { width: number; height: number };
}): Promise<VisualPageComparison[]> {
  const { browser, origin, leftPages, rightPages, viewport } = input;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/pdf-raster.html`, { waitUntil: "domcontentloaded" });
    const raw = await page.evaluate(async ({ left, right }) => {
      const results: Array<VisualPageMetrics & { pageNumber: number; dimensions: { width: number; height: number }; diffDataUrl: string }> = [];
      const count = Math.min(left.length, right.length);
      for (let index = 0; index < count; index++) {
        const [leftImage, rightImage] = await Promise.all([left[index]!.dataUrl, right[index]!.dataUrl].map((src) => new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = src;
        })));
        const width = Math.min(leftImage.naturalWidth, rightImage.naturalWidth);
        const height = Math.min(leftImage.naturalHeight, rightImage.naturalHeight);
        const leftCanvas = document.createElement("canvas");
        leftCanvas.width = width;
        leftCanvas.height = height;
        const rightCanvas = document.createElement("canvas");
        rightCanvas.width = width;
        rightCanvas.height = height;
        const diffCanvas = document.createElement("canvas");
        diffCanvas.width = width;
        diffCanvas.height = height;
        const leftContext = leftCanvas.getContext("2d")!;
        const rightContext = rightCanvas.getContext("2d")!;
        const diffContext = diffCanvas.getContext("2d")!;
        leftContext.drawImage(leftImage, 0, 0, width, height, 0, 0, width, height);
        rightContext.drawImage(rightImage, 0, 0, width, height, 0, 0, width, height);
        const leftData = leftContext.getImageData(0, 0, width, height).data;
        const rightData = rightContext.getImageData(0, 0, width, height).data;
        const diff = diffContext.createImageData(width, height);

        let changed = 0;
        let significantChanged = 0;
        let absoluteError = 0;
        let intersection = 0;
        let union = 0;
        const darkLeft = new Uint8Array(width * height);
        const darkRight = new Uint8Array(width * height);

        for (let pixel = 0; pixel < width * height; pixel++) {
          const offset = pixel * 4;
          const delta = Math.max(
            Math.abs(leftData[offset]! - rightData[offset]!),
            Math.abs(leftData[offset + 1]! - rightData[offset + 1]!),
            Math.abs(leftData[offset + 2]! - rightData[offset + 2]!),
          );
          absoluteError += Math.abs(leftData[offset]! - rightData[offset]!)
            + Math.abs(leftData[offset + 1]! - rightData[offset + 1]!)
            + Math.abs(leftData[offset + 2]! - rightData[offset + 2]!);
          if (delta > 0) changed++;
          if (delta > 32) significantChanged++;

          const leftAny = leftData[offset] !== 255 || leftData[offset + 1] !== 255 || leftData[offset + 2] !== 255;
          const rightAny = rightData[offset] !== 255 || rightData[offset + 1] !== 255 || rightData[offset + 2] !== 255;
          if (leftAny || rightAny) union++;
          if (leftAny && rightAny) intersection++;

          darkLeft[pixel] = (leftData[offset]! + leftData[offset + 1]! + leftData[offset + 2]!) / 3 < 245 ? 1 : 0;
          darkRight[pixel] = (rightData[offset]! + rightData[offset + 1]! + rightData[offset + 2]!) / 3 < 245 ? 1 : 0;

          diff.data[offset] = 255;
          diff.data[offset + 1] = 0;
          diff.data[offset + 2] = 0;
          diff.data[offset + 3] = delta;
        }
        diffContext.putImageData(diff, 0, 0);

        let matchLeftR1 = 0, matchLeftR2 = 0, countLeft = 0;
        let matchRightR1 = 0, matchRightR2 = 0, countRight = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const pixel = y * width + x;
            if (darkLeft[pixel]) {
              countLeft++;
              let hit1 = false, hit2 = false;
              for (let dy = -2; dy <= 2 && !hit1; dy++) {
                for (let dx = -2; dx <= 2 && !hit1; dx++) {
                  const ny = y + dy, nx = x + dx;
                  if (ny >= 0 && ny < height && nx >= 0 && nx < width && darkRight[ny * width + nx]) {
                    hit2 = true;
                    if (Math.abs(dy) <= 1 && Math.abs(dx) <= 1) hit1 = true;
                  }
                }
              }
              if (hit1) matchLeftR1++;
              if (hit2) matchLeftR2++;
            }
            if (darkRight[pixel]) {
              countRight++;
              let hit1 = false, hit2 = false;
              for (let dy = -2; dy <= 2 && !hit1; dy++) {
                for (let dx = -2; dx <= 2 && !hit1; dx++) {
                  const ny = y + dy, nx = x + dx;
                  if (ny >= 0 && ny < height && nx >= 0 && nx < width && darkLeft[ny * width + nx]) {
                    hit2 = true;
                    if (Math.abs(dy) <= 1 && Math.abs(dx) <= 1) hit1 = true;
                  }
                }
              }
              if (hit1) matchRightR1++;
              if (hit2) matchRightR2++;
            }
          }
        }

        const totalPixels = width * height;
        results.push({
          pageNumber: left[index]!.pageNumber,
          dimensions: { width, height },
          changedPixelRatio: changed / totalPixels,
          significantChangedRatio: significantChanged / totalPixels,
          meanAbsoluteChannelError: absoluteError / (totalPixels * 3),
          foregroundIntersectionOverUnion: union ? intersection / union : 1,
          dilatedForegroundMinRecallR1: Math.min(countLeft ? matchLeftR1 / countLeft : 1, countRight ? matchRightR1 / countRight : 1),
          dilatedForegroundMinRecallR2: Math.min(countLeft ? matchLeftR2 / countLeft : 1, countRight ? matchRightR2 / countRight : 1),
          diffDataUrl: diffCanvas.toDataURL("image/png"),
        });
      }
      return results;
    }, { left: leftPages, right: rightPages });

    return raw.map((item) => ({
      ...item,
      classification: classifyVisualMetrics(item),
      threshold: "diagnostic; calibrated baseline (not a pass/fail gate)",
    }));
  } finally {
    await context.close();
  }
}

export async function digestDirectory(directory: string): Promise<string> {
  const files = (await listPackageFiles(directory)).filter((file) => !file.endsWith(".pdf")).sort();
  const hash = createHash("sha256");
  for (const relative of files) hash.update(relative).update("\0").update(await readFile(path.join(directory, relative)));
  return hash.digest("hex");
}

export async function listPackageFiles(directory: string, base = directory): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listPackageFiles(absolute, base));
    else if (entry.isFile()) files.push(path.relative(base, absolute).split(path.sep).join("/"));
    else throw new Error("Pacote editorial contém recurso que não é arquivo regular.");
  }
  return files;
}

export function createFixturePng(variant: "landscape" | "portrait-plate"): Buffer {
  const width = variant === "landscape" ? 160 : 120;
  const height = variant === "landscape" ? 80 : 60;
  const scanlines = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    for (let x = 0; x < width; x++) {
      const pixel = row + 1 + x * 3;
      if (variant === "landscape") {
        const mountain = y > 52 - Math.abs(x - 42) * 0.45 || y > 60 - Math.abs(x - 112) * 0.5;
        scanlines[pixel] = mountain ? 82 : 232;
        scanlines[pixel + 1] = mountain ? 99 : 226;
        scanlines[pixel + 2] = mountain ? 75 : 210;
      } else {
        const tower = x > 45 && x < 75 && y > 12;
        scanlines[pixel] = tower ? 120 : 210;
        scanlines[pixel + 1] = tower ? 45 : 195;
        scanlines[pixel + 2] = tower ? 55 : 175;
      }
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const typeBytes = Buffer.from(type, "ascii");
    const content = Buffer.concat([typeBytes, data]);
    const header = Buffer.alloc(4);
    header.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(content));
    return Buffer.concat([header, content, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(scanlines)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sha256Bytes(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}
