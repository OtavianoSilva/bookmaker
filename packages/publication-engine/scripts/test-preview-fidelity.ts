import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { BOOK_FORMATS, parseTemplateManifest } from "@bookmaker/book-schema";
import { createPublicationPackage } from "../src/publication-package";
import { PUBLICATION_ENGINE_VERSION, resolveDesign } from "../src/index";
import { createVivliostyleRunner, VIVLIOSTYLE_VERSION } from "../src/vivliostyle-runner";
import { compareFidelity, type FidelityObservation } from "../src/fidelity";
import { validatePdfBuffer } from "./pdf-validation";

const engineDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDirectory = path.resolve(engineDirectory, "../..");
const require = createRequire(path.join(repoDirectory, "apps/web/package.json"));
const { chromium } = require("playwright") as typeof import("playwright");
const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? process.env.BOOKMAKER_BROWSER_PATH ?? chromium.executablePath();
const cliDirectory = path.join(repoDirectory, "node_modules", "@vivliostyle", "cli");
const pdfjsDirectory = path.join(engineDirectory, "node_modules", "pdfjs-dist");
const cliMetadata = JSON.parse(await readFile(path.join(cliDirectory, "package.json"), "utf8")) as {
  version: string; dependencies: Record<string, string>; bin: string | Record<string, string>;
};
const rootMetadata = JSON.parse(await readFile(path.join(repoDirectory, "package.json"), "utf8")) as { packageManager: string };
assert.equal(cliMetadata.version, VIVLIOSTYLE_VERSION);
const viewerVersion = cliMetadata.dependencies["@vivliostyle/viewer"];
assert.ok(viewerVersion, "CLI precisa fixar a versão do Viewer");
const viewerPackageDirectory = path.join(repoDirectory, "node_modules", ".pnpm", `@vivliostyle+viewer@${viewerVersion}`, "node_modules", "@vivliostyle", "viewer");
const viewerDirectory = path.join(viewerPackageDirectory, "lib");
const coreMetadata = JSON.parse(await readFile(path.resolve(viewerPackageDirectory, "../core/package.json"), "utf8")) as { version: string };
const coreVersion = coreMetadata.version;
const cliBin = typeof cliMetadata.bin === "string" ? cliMetadata.bin : cliMetadata.bin.vivliostyle;
assert.ok(cliBin);

const templateId = "classic-novel";
const formatId = "A4";
const format = BOOK_FORMATS.find((item) => item.id === formatId)!;
assert.ok(format, `formato ${formatId} deve existir no schema do Bookmaker`);
const fixtureImageName = "fixture.png";
const imageSentinel = "https://fixture.invalid/bookmaker-6b3-illustration.png";
const chapterExpectations = [
  { title: "Capítulo 1 — O sinal na trilha", marker: "FIDELIDADE_6B3_CAPITULO_01" },
  { title: "Capítulo 2 — A estação vazia", marker: "FIDELIDADE_6B3_CAPITULO_02" },
];
const fixtureBook = {
  title: "A trilha da estação — Fixture de fidelidade",
  subtitle: "Composição local e reproduzível",
  author: "Bookmaker — ensaio editorial",
  language: "pt-BR",
  sections: [
    { id: "title", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [] } },
    { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário", position: 1, content: { type: "doc", content: [] } },
    ...chapterExpectations.map((chapter, index) => ({
      id: `chapter-${index + 1}`, type: "CHAPTER", title: chapter.title, position: index + 2,
      content: { type: "doc", content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: index === 0 ? "A trilha" : "A estação" }] },
        { type: "paragraph", content: [{ type: "text", text: `Marcador ${chapter.marker} — A luz atravessou as árvores e revelou o caminho antigo. ` + "A narradora guardou o mapa e seguiu em silêncio. ".repeat(5) }] },
        ...(index === 0 ? [
          { type: "paragraph", content: [{ type: "image", attrs: { src: imageSentinel, alt: "Ilustração local da trilha" } }] },
          { type: "sceneBreak" },
          { type: "paragraph", content: [{ type: "text", text: "A porta da estação rangeu antes do amanhecer." }, { type: "footnote", attrs: { text: "Registro de prova de nota de rodapé." } }] },
        ] : []),
        ...Array.from({ length: 8 }, () => ({ type: "paragraph", content: [{ type: "text", text: "A estação permanecia vazia enquanto a névoa cobria os trilhos. " .repeat(3) }] })),
      ] },
    })),
  ],
};

const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "bookmaker-fidelity-6b3-"));
const artifactDirectory = path.resolve(repoDirectory, process.env.BOOKMAKER_FIDELITY_ARTIFACT_DIR ?? "artifacts/preview-fidelity");
const templateDirectory = path.join(repoDirectory, "templates", templateId);
const fontDirectory = path.join(repoDirectory, "templates", "fonts");
const browserErrors: string[] = [];
const externalRequests: string[] = [];
const failedLocalResponses: Array<{ url: string; status: number }> = [];
const publicationResponses: Array<{ url: string; status: number }> = [];
const pageCaptures: Array<{ pageNumber: number; screenshot: string; dataUrl: string }> = [];
let server: ReturnType<typeof createServer> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let publicationDirectory = "";

try {
  await mkdir(artifactDirectory, { recursive: true });
  const [manifestText, themeCss] = await Promise.all([
    readFile(path.join(templateDirectory, "template.json"), "utf8"),
    readFile(path.join(templateDirectory, "theme.css"), "utf8"),
  ]);
  const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
  assert.ok(manifest.supportedFormats.includes(formatId));
  const design = resolveDesign({ manifest, themeCss, formatId });
  const pkg = await createPublicationPackage({ book: fixtureBook, design, outputRoot: outputDirectory, fontSourceDirectory: fontDirectory });
  publicationDirectory = pkg.directory;
  let html = await readFile(pkg.htmlPath, "utf8");
  assert.ok(html.includes(imageSentinel), "fixture deve conter exatamente a imagem editorial serializada");
  html = html.replace(imageSentinel, `./${fixtureImageName}`);
  assert.doesNotMatch(html, /(?:src|href)\s*=\s*["']https?:\/\//iu, "fixture HTML deve referenciar somente recursos locais");
  assert.doesNotMatch(themeCss, /url\(\s*["']?https?:\/\//iu, "CSS do template não pode requisitar recursos externos");
  await writeFile(pkg.htmlPath, html, "utf8");
  await writeFile(path.join(publicationDirectory, fixtureImageName), createFixturePng());

  const revisionIdentity = sha256(stableJson({ book: fixtureBook, design }));
  const packageDigestBefore = await digestDirectory(publicationDirectory);
  const publicationId = `fixture-${templateId}-${formatId}-${packageDigestBefore}`;
  const renderConfig = { viewer: "renderAllPages=true;spread=false;zoom=auto", viewportWidthPx: 1440, viewportHeightPx: 1250, pdf: "allowScripts=false" };
  const pdfPath = path.join(publicationDirectory, "book.pdf");
  const cliPath = path.resolve(cliDirectory, cliBin);
  await createVivliostyleRunner({ cliPath })({
    inputFile: pkg.htmlPath, outputFile: pdfPath, cwd: publicationDirectory,
    timeoutMs: 180_000, browserPath,
  });
  const pdfBytes = await readFile(pdfPath);
  const packageDigestAfterPdf = await digestDirectory(publicationDirectory);
  assert.equal(packageDigestAfterPdf, packageDigestBefore, "CLI não pode alterar o pacote-base durante a renderização");
  const pdfValidation = await validatePdfBuffer(pdfBytes, {
    widthMm: design.widthMm,
    heightMm: design.heightMm,
    expectedFontFamily: design.typography.family.split(",", 1)[0]!.trim(),
    chapters: chapterExpectations,
  });
  const pdfMetrics = await capturePdf(pdfBytes, design.widthMm, design.heightMm, design.typography.family.split(",", 1)[0]!.trim());
  await writeFile(path.join(artifactDirectory, "classic-novel-A4.pdf"), pdfBytes);
  await writeFile(path.join(artifactDirectory, "classic-novel-A4-pdf-pages.json"), `${JSON.stringify(pdfMetrics.pages, null, 2)}\n`, "utf8");

  server = createServer((request, response) => { void serveLocalAsset(request, response, publicationDirectory, viewerDirectory, pdfjsDirectory, pdfPath); });
  await new Promise<void>((resolve, reject) => { server!.once("error", reject); server!.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, executablePath: browserPath });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1250 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("console", (message) => { if (message.type() === "error") browserErrors.push(message.text()); });
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) failedLocalResponses.push({ url: response.url(), status: response.status() });
    if (response.url().includes("/publication/")) publicationResponses.push({ url: new URL(response.url()).pathname, status: response.status() });
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== "127.0.0.1" || url.port !== String(address.port)) externalRequests.push(request.url());
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1" || url.port !== String(address.port)) {
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  const viewerUrl = `${origin}/#src=${origin}/publication/index.html&bookMode=false&renderAllPages=true&spread=false`;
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
  const pageMetrics: FidelityObservation["pages"] = [];
  const pagePositions: Array<{ pageNumber: number; boundsCssPx: { x: number; y: number; width: number; height: number }; textElements: unknown[]; elementsAtCenter: unknown[] }> = [];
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
      return {
        page: {
        widthMm: cssWidth * 25.4 / 96,
        heightMm: cssHeight * 25.4 / 96,
        text: element.innerText,
        },
        boundsCssPx: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        textElements,
        elementsAtCenter: document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).slice(0, 6).map((item) => {
          const itemRect = item.getBoundingClientRect();
          return { tag: item.tagName.toLowerCase(), id: item.id, className: typeof item.className === "string" ? item.className.slice(0, 120) : "", background: getComputedStyle(item).backgroundColor, x: itemRect.x, y: itemRect.y, width: itemRect.width, height: itemRect.height };
        }),
      };
    }, pageIndex);
    assert.ok(pageResult, `Viewer não materializou a página física ${currentPageNumber}`);
    pageMetrics.push(pageResult.page);
    pagePositions.push({ pageNumber: currentPageNumber, boundsCssPx: pageResult.boundsCssPx, textElements: pageResult.textElements, elementsAtCenter: pageResult.elementsAtCenter });
    if (currentPageNumber === 1) await page.screenshot({ path: path.join(artifactDirectory, "classic-novel-A4-viewer-viewport-page-1.png") });
    const screenshot = path.join(artifactDirectory, `classic-novel-A4-viewer-page-${currentPageNumber}.png`);
    assert.ok(pageResult.boundsCssPx.y >= 0 && pageResult.boundsCssPx.y + pageResult.boundsCssPx.height <= renderConfig.viewportHeightPx,
      `página ${currentPageNumber} excede o viewport configurado para screenshot: ${JSON.stringify(pageResult.boundsCssPx)}`);
    const screenshotBytes = await page.screenshot({ path: screenshot, clip: pageResult.boundsCssPx });
    pageCaptures.push({ pageNumber: currentPageNumber, screenshot, dataUrl: `data:image/png;base64,${screenshotBytes.toString("base64")}` });
    const isLastPage = await page.locator("#vivliostyle-page-navigation-right").getAttribute("aria-disabled") === "true";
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
  const viewerPageCount = pageMetrics.length;
  assert.ok(viewerPageCount > 0, `Viewer não apresentou páginas: ${JSON.stringify(viewerUi)}`);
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
  const viewerMetrics = {
    pages: pageMetrics,
    loadedFonts: resources.loadedFonts,
    loadedImages: resources.loadedImages,
  };
  assert.ok(viewerMetrics.pages.length > 0, `Viewer não apresentou caixas de página; frames=${JSON.stringify(page.frames().map((frame) => frame.url()))}; falhas=${JSON.stringify(failedLocalResponses)}; browser=${JSON.stringify(browserErrors)}; state=${JSON.stringify(await page.evaluate(() => ({ slider: document.querySelector<HTMLInputElement>("#vivliostyle-page-slider")?.outerHTML, total: document.querySelector("#vivliostyle-total-pages")?.textContent })))};`);
  assert.deepEqual(externalRequests, [], `requisitou serviço externo: ${externalRequests.join(", ")}`);
  assert.deepEqual(browserErrors, [], `Viewer emitiu erro: ${browserErrors.join(" | ")}`);

  await page.goto(`${origin}/pdf-raster.html`, { waitUntil: "domcontentloaded" });
  const pdfRaster = await page.evaluate(async ({ pdfUrl, workerUrl, targetWidth, viewerPages }) => {
    const pdfjs = await import("/pdfjs/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const loadingTask = pdfjs.getDocument({ url: pdfUrl });
    const pdfDocument = await loadingTask.promise;
    const pages: Array<{ pageNumber: number; width: number; height: number; dataUrl: string }> = [];
    for (let number = 1; number <= pdfDocument.numPages; number++) {
      const pdfPage = await pdfDocument.getPage(number);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      const viewport = pdfPage.getViewport({ scale: targetWidth / baseViewport.width });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas 2D indisponível para rasterizar a página do PDF.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvasContext: context, viewport }).promise;
      pages.push({ pageNumber: number, width: canvas.width, height: canvas.height, dataUrl: canvas.toDataURL("image/png") });
    }
    await loadingTask.destroy();
    return pages.map((pdf, index) => ({ ...pdf, viewer: viewerPages[index]?.dataUrl ?? "" }));
  }, {
    pdfUrl: `${origin}/book.pdf`, workerUrl: `${origin}/pdfjs/legacy/build/pdf.worker.mjs`,
    targetWidth: pagePositions[0]!.boundsCssPx.width, viewerPages: pageCaptures,
  });
  const visualComparison = await page.evaluate(async (pages) => {
    const results: Array<{ pageNumber: number; dimensions: { width: number; height: number }; changedPixelRatio: number; meanAbsoluteChannelError: number; foregroundIntersectionOverUnion: number; diffDataUrl: string }> = [];
    for (const page of pages) {
      const [viewerImage, pdfImage] = await Promise.all([page.viewer, page.dataUrl].map((src) => new Promise<HTMLImageElement>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; })));
      const width = Math.min(viewerImage.naturalWidth, pdfImage.naturalWidth);
      const height = Math.min(viewerImage.naturalHeight, pdfImage.naturalHeight);
      const viewerCanvas = document.createElement("canvas"); viewerCanvas.width = width; viewerCanvas.height = height;
      const pdfCanvas = document.createElement("canvas"); pdfCanvas.width = width; pdfCanvas.height = height;
      const diffCanvas = document.createElement("canvas"); diffCanvas.width = width; diffCanvas.height = height;
      const viewerContext = viewerCanvas.getContext("2d")!, pdfContext = pdfCanvas.getContext("2d")!, diffContext = diffCanvas.getContext("2d")!;
      viewerContext.drawImage(viewerImage, 0, 0, width, height, 0, 0, width, height); pdfContext.drawImage(pdfImage, 0, 0, width, height, 0, 0, width, height);
      const viewer = viewerContext.getImageData(0, 0, width, height).data;
      const pdf = pdfContext.getImageData(0, 0, width, height).data;
      const diff = diffContext.createImageData(width, height);
      let changed = 0, absoluteError = 0, intersection = 0, union = 0;
      for (let pixel = 0; pixel < width * height; pixel++) {
        const offset = pixel * 4;
        const delta = Math.max(Math.abs(viewer[offset]! - pdf[offset]!), Math.abs(viewer[offset + 1]! - pdf[offset + 1]!), Math.abs(viewer[offset + 2]! - pdf[offset + 2]!));
        absoluteError += Math.abs(viewer[offset]! - pdf[offset]!) + Math.abs(viewer[offset + 1]! - pdf[offset + 1]!) + Math.abs(viewer[offset + 2]! - pdf[offset + 2]!);
        const changedPixel = delta > 0;
        if (changedPixel) changed++;
        const viewerDark = viewer[offset] !== 255 || viewer[offset + 1] !== 255 || viewer[offset + 2] !== 255;
        const pdfDark = pdf[offset] !== 255 || pdf[offset + 1] !== 255 || pdf[offset + 2] !== 255;
        if (viewerDark || pdfDark) union++;
        if (viewerDark && pdfDark) intersection++;
        diff.data[offset] = 255; diff.data[offset + 1] = 0; diff.data[offset + 2] = 0; diff.data[offset + 3] = delta;
      }
      diffContext.putImageData(diff, 0, 0);
      results.push({ pageNumber: page.pageNumber, dimensions: { width, height }, changedPixelRatio: changed / (width * height), meanAbsoluteChannelError: absoluteError / (width * height * 3), foregroundIntersectionOverUnion: union ? intersection / union : 1, diffDataUrl: diffCanvas.toDataURL("image/png") });
    }
    return results;
  }, pdfRaster);
  for (const visual of visualComparison) {
    const diffPath = path.join(artifactDirectory, `classic-novel-A4-diff-page-${visual.pageNumber}.png`);
    await writeFile(diffPath, Buffer.from(visual.diffDataUrl.split(",")[1]!, "base64"));
  }

  const packageDigestFinal = await digestDirectory(publicationDirectory);
  assert.equal(packageDigestFinal, packageDigestBefore, "o pacote deve permanecer byte a byte idêntico após ambas as medições");
  const shared = {
    publicationId,
    revisionIdentity,
    packageDigest: packageDigestBefore,
    templateId,
    formatId,
    renderConfig,
    versions: { engine: PUBLICATION_ENGINE_VERSION, viewer: viewerVersion, core: coreVersion, cli: cliMetadata.version, browser: browser.version(), node: process.version, pnpm: rootMetadata.packageManager },
  };
  const viewerObservation: FidelityObservation = { ...shared, renderer: "viewer", pages: viewerMetrics.pages, loadedFonts: viewerMetrics.loadedFonts, loadedImages: viewerMetrics.loadedImages };
  const pdfObservation: FidelityObservation = { ...shared, renderer: "pdf", pages: pdfMetrics.pages, loadedFonts: pdfMetrics.loadedFonts, loadedImages: pdfMetrics.loadedImages };
  const comparison = compareFidelity(viewerObservation, pdfObservation);
  const report = {
    schemaVersion: 1,
    identity: shared,
    packageFiles: await Promise.all((await listPackageFiles(publicationDirectory)).filter((file) => file !== "book.pdf").sort().map(async (file) => ({ path: file, sha256: sha256Bytes(await readFile(path.join(publicationDirectory, file))) }))),
    viewer: viewerObservation,
    viewerUi,
    viewerPagePositions: pagePositions,
    pdf: pdfObservation,
    pdfValidation,
    renderedPdfSha256: sha256Bytes(pdfBytes),
    viewerResourceEvidence: resources,
    localResponses: publicationResponses,
    failedResponses: failedLocalResponses,
    browserErrors,
    comparison,
    captures: [
      ...pageCaptures.map(({ pageNumber, screenshot }) => ({ renderer: "viewer", pageNumber, screenshot: path.basename(screenshot) })),
      { renderer: "viewer-viewport", pageNumber: 1, screenshot: "classic-novel-A4-viewer-viewport-page-1.png" },
      ...pdfRaster.map(({ pageNumber }) => ({ renderer: "pdf", pageNumber, screenshot: `classic-novel-A4-pdf-page-${pageNumber}.png` })),
      ...visualComparison.map((visual) => ({ renderer: "difference", pageNumber: visual.pageNumber, screenshot: `classic-novel-A4-diff-page-${visual.pageNumber}.png` })),
    ],
    visualComparison: visualComparison.map((visual) => ({
      pageNumber: visual.pageNumber,
      dimensions: visual.dimensions,
      changedPixelRatio: visual.changedPixelRatio,
      meanAbsoluteChannelError: visual.meanAbsoluteChannelError,
      foregroundIntersectionOverUnion: visual.foregroundIntersectionOverUnion,
      threshold: "diagnostic; no pass/fail threshold declared",
    })),
    externalRequests,
    networkPolicy: { browser: "somente loopback", packageAssetReferences: "somente locais", externalRequestsObserved: externalRequests.length },
  };
  await Promise.all(pdfRaster.map(async (pdf) => writeFile(path.join(artifactDirectory, `classic-novel-A4-pdf-page-${pdf.pageNumber}.png`), Buffer.from(pdf.dataUrl.split(",")[1]!, "base64"))));
  await writeFile(path.join(artifactDirectory, "classic-novel-A4-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  process.stdout.write(`FIDELITY_REPORT=${JSON.stringify({ templateId, formatId, publicationId, revisionIdentity, packageDigest: packageDigestBefore, viewerPages: viewerMetrics.pages.length, pdfPages: pdfMetrics.pages.length, verdict: comparison.verdict, checks: comparison.checks })}\n`);
  assert.equal(comparison.verdict, "pass", JSON.stringify(comparison, null, 2));
} finally {
  await browser?.close();
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  await rm(outputDirectory, { recursive: true, force: true });
}

async function capturePdf(bytes: Uint8Array, widthMm: number, heightMm: number, expectedFontFamily: string): Promise<Pick<FidelityObservation, "pages" | "loadedFonts" | "loadedImages">> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  try {
    const document = await loading.promise;
    const fonts = new Set<string>();
    const embeddedFontNames = [...Buffer.from(bytes).toString("latin1").matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_-]+)/gu)].map((match) => match[1]!);
    const familyNeedle = expectedFontFamily.replace(/[^a-z0-9]/giu, "").toLowerCase();
    if (embeddedFontNames.some((name) => name.replace(/^[A-Z]{6}\+/u, "").replace(/[^a-z0-9]/giu, "").toLowerCase().includes(familyNeedle))) fonts.add(expectedFontFamily);
    const images = new Set<string>();
    const operationNames = new Set<string>();
    const pages: FidelityObservation["pages"] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const [x0, y0, x1, y1] = page.view;
      const text = await page.getTextContent();
      const items = text.items.flatMap((item) => "str" in item && "fontName" in item ? [item] : []);
      for (const item of items) {
        const family = text.styles[item.fontName]?.fontFamily?.split(",", 1)[0]?.replace(/["']/g, "").trim();
        if (family && family.toLowerCase() !== "sans-serif" && family.toLowerCase() !== "serif") fonts.add(family);
      }
      const operators = await page.getOperatorList();
      for (const operator of new Set(operators.fnArray)) {
        operationNames.add(Object.entries(pdfjs.OPS).find(([, value]) => value === operator)?.[0] ?? `unknown:${operator}`);
      }
      const imageOperatorIds = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject].filter(Number.isInteger));
      const paintedImage = operators.fnArray.some((operator) => imageOperatorIds.has(operator));
      if (paintedImage) images.add(fixtureImageName);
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
    if (!images.has(fixtureImageName)) process.stderr.write(`PDF_OPERATOR_DEBUG=${JSON.stringify([...operationNames])}\n`);
    assert.ok(images.has(fixtureImageName), "PDF.js não encontrou operador de pintura raster/vetorial correspondente à ilustração no PDF real");
    return { pages, loadedFonts: [...fonts], loadedImages: [...images] };
  } finally {
    await loading.destroy();
  }
}

async function serveLocalAsset(request: IncomingMessage, response: ServerResponse, packageRoot: string, viewerRoot: string, pdfjsRoot: string, pdfPath: string): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") { response.writeHead(405).end(); return; }
  try {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
    if (pathname === "/pdf-raster.html") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end("<!doctype html><meta charset=utf-8><title>PDF rasterizer</title>");
      return;
    }
    if (pathname === "/book.pdf") {
      response.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": "inline; filename=book.pdf", "Cache-Control": "no-store" });
      response.end(request.method === "HEAD" ? undefined : await readFile(pdfPath));
      return;
    }
    const isPublication = pathname.startsWith("/publication/");
    const isPdfJs = pathname.startsWith("/pdfjs/");
    const root = isPublication ? packageRoot : isPdfJs ? pdfjsRoot : viewerRoot;
    const relative = isPublication ? pathname.slice("/publication/".length) : isPdfJs ? pathname.slice("/pdfjs/".length) : pathname === "/" ? "index.html" : pathname.slice(1);
    const absolute = path.resolve(root, relative);
    const fromRoot = path.relative(root, absolute);
    if (!relative || fromRoot.startsWith(`..${path.sep}`) || path.isAbsolute(fromRoot)) { response.writeHead(404).end(); return; }
    const info = await stat(absolute);
    if (!info.isFile()) { response.writeHead(404).end(); return; }
    const body = await readFile(absolute);
    const extension = path.extname(absolute).toLowerCase();
    const type = ({ ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".bcmap": "application/octet-stream", ".wasm": "application/wasm" } as Record<string, string>)[extension] ?? "application/octet-stream";
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404).end();
  }
}

async function digestDirectory(directory: string): Promise<string> {
  const files = (await listPackageFiles(directory)).filter((file) => file !== "book.pdf").sort();
  const hash = createHash("sha256");
  for (const relative of files) hash.update(relative).update("\0").update(await readFile(path.join(directory, relative)));
  return hash.digest("hex");
}

function createFixturePng(): Buffer {
  const width = 160, height = 80;
  const scanlines = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    for (let x = 0; x < width; x++) {
      const pixel = row + 1 + x * 3;
      const mountain = y > 52 - Math.abs(x - 42) * 0.45 || y > 60 - Math.abs(x - 112) * 0.5;
      scanlines[pixel] = mountain ? 82 : 232;
      scanlines[pixel + 1] = mountain ? 99 : 226;
      scanlines[pixel + 2] = mountain ? 75 : 210;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const typeBytes = Buffer.from(type, "ascii");
    const content = Buffer.concat([typeBytes, data]);
    const header = Buffer.alloc(4); header.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(content));
    return Buffer.concat([header, content, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(scanlines)), chunk("IEND", Buffer.alloc(0)),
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

async function listPackageFiles(directory: string, base = directory): Promise<string[]> {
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

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

function sha256(value: string): string { return createHash("sha256").update(value).digest("hex"); }
function sha256Bytes(value: Uint8Array): string { return createHash("sha256").update(value).digest("hex"); }
