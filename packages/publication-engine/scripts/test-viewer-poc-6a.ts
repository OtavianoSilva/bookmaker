import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(path.join(root, "apps/web/package.json"));
const { chromium } = require("playwright") as typeof import("playwright");
const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  ?? path.join(os.homedir(), "AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe");
const browser = await chromium.launch({ headless: true, executablePath: browserPath });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const browserErrors: string[] = [];
const resourceResults: Array<{ url: string; status: number; type: string }> = [];
const httpFailures: Array<{ url: string; status: number }> = [];
const allRequests: string[] = [];
const expectedRejectedUrls = new Set<string>();
const screenshotDirectory = path.join(os.tmpdir(), "bookmaker-preview-poc-6a-screenshots");
await mkdir(screenshotDirectory, { recursive: true });
page.on("console", (message) => { if (message.type() === "error") browserErrors.push(`${message.text()} @ ${JSON.stringify(message.location())}`); });
page.on("pageerror", (error) => browserErrors.push(`pageerror: ${error.message}`));
page.on("request", (request) => allRequests.push(request.url()));
page.on("response", (response) => {
  const url = response.url();
  if (response.status() >= 400) httpFailures.push({ url, status: response.status() });
  if (url.includes("/api/poc-preview-6a/document/") || url.includes(":4173/")) {
    resourceResults.push({ url, status: response.status(), type: response.request().resourceType() });
  }
});

const scenarios = [
  { bookId: "bookmaker-demo-book", templateId: "classic-novel", formatId: "A4" },
  { bookId: "bookmaker-demo-book", templateId: "classic-horror", formatId: "A5" },
] as const;
const modes = [true, false].flatMap((renderAllPages) => ["auto", "false", "true"].map((spread) => ({ renderAllPages, spread })));
const results: Array<Record<string, unknown>> = [];
const hostUrl = "http://127.0.0.1:3000/poc-preview-6a";
const assertLocalUrl = (url: string) => {
  const host = new URL(url).host;
  assert.ok(host === "127.0.0.1:3000" || host === "127.0.0.1:4173", `recurso fora das origens locais: ${url}`);
};

try {
  await page.goto(hostUrl, { waitUntil: "domcontentloaded" });
  for (const scenario of scenarios) {
    const created = await page.request.post("http://127.0.0.1:3000/api/poc-preview-6a/session", { data: scenario });
    assert.equal(created.status(), 200, `sessão autorizada falhou: ${created.status()} ${await created.text()}`);
    const session = await created.json() as {
      token: string; bookId: string; templateId: string; formatId: string;
      widthMm: number; heightMm: number; fontFamily: string; fontAssets: string[];
      documentUrl: string; viewerOrigin: string;
    };
    assert.equal(session.bookId, scenario.bookId);
    assert.equal(session.templateId, scenario.templateId);
    assert.equal(session.formatId, scenario.formatId);
    assert.equal(session.widthMm, scenario.formatId === "A4" ? 210 : 148);
    assert.equal(session.heightMm, scenario.formatId === "A4" ? 297 : 210);

    const cssResponse = await page.request.get(session.documentUrl.replace("index.html", "publication.css"), { headers: { Origin: session.viewerOrigin } });
    assert.equal(cssResponse.status(), 200, "CSS de publicação deve ser entregue à origem local do Viewer");
    const publicationCss = await cssResponse.text();
    assert.match(publicationCss, new RegExp(`@page \\{ size: ${session.widthMm}mm ${session.heightMm}mm;`), "CSS deve manter o formato físico escolhido");
    const htmlResponse = await page.request.get(session.documentUrl, { headers: { Origin: session.viewerOrigin } });
    assert.equal(htmlResponse.status(), 200);
    const publicationHtml = await htmlResponse.text();
    assert.doesNotMatch(publicationHtml, /<script\b/i, "documento publicado não pode trazer scripts executáveis");
    assert.match(htmlResponse.headers()["content-security-policy"] ?? "", /script-src 'none'/);

    const wrongOrigin = await page.request.get(session.documentUrl, { headers: { Origin: "http://127.0.0.1:4999" } });
    assert.equal(wrongOrigin.status(), 403, "origem desconhecida não pode ler o documento");
    expectedRejectedUrls.add(wrongOrigin.url());
    const forbiddenAsset = await page.request.get(session.documentUrl.replace("index.html", "..%2F..%2F..%2F..%2F.env"), { headers: { Origin: session.viewerOrigin } });
    assert.equal(forbiddenAsset.status(), 404, "path traversal deve ser recusado");
    expectedRejectedUrls.add(forbiddenAsset.url());

    for (const mode of modes) {
      const startedAt = Date.now();
      const viewerUrl = `${session.viewerOrigin}/#src=${session.documentUrl}&bookMode=false&renderAllPages=${mode.renderAllPages}&spread=${mode.spread}`;
      assertLocalUrl(viewerUrl);
      await page.locator("#preview-poc-viewer").evaluate((element, src) => { (element as HTMLIFrameElement).src = src; }, viewerUrl);
      const viewer = page.frameLocator("#preview-poc-viewer");
      await viewer.locator("#vivliostyle-viewer-viewport").waitFor({ timeout: 60_000 });
      await viewer.locator("#vivliostyle-total-pages").waitFor({ timeout: 60_000 });
      await page.waitForTimeout(700);

      let totalPagesText = "";
      let pageMax = 0;
      for (let attempt = 0; attempt < 40 && pageMax < 2; attempt++) {
        totalPagesText = (await viewer.locator("#vivliostyle-total-pages").innerText().catch(() => "")).trim();
        pageMax = Number(await viewer.locator("#vivliostyle-page-slider").getAttribute("max").catch(() => "0"));
        if (pageMax < 2) await page.waitForTimeout(250);
      }
      const pageNumber = viewer.locator("#vivliostyle-page-number");
      const initialPage = await pageNumber.inputValue().catch(() => "1");
      const viewportMetrics = await viewer.locator("#vivliostyle-viewer-viewport").evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          iframeCount: element.querySelectorAll("iframe").length,
          pageNodes: element.querySelectorAll(".vivliostyle-page-container, .vivliostyle-page").length,
          width: rect.width,
          height: rect.height,
        };
      });
      const jsHeapUsedBytes = await viewer.locator("body").evaluate((element) => {
        const performanceWithMemory = element.ownerDocument.defaultView?.performance as (Performance & { memory?: { usedJSHeapSize: number } }) | undefined;
        return performanceWithMemory?.memory?.usedJSHeapSize ?? null;
      });
      if (pageMax < 2) {
        const diagnostic = {
          status: await viewer.locator("body").getAttribute("data-vivliostyle-viewer-status"),
          text: (await viewer.locator("body").innerText()).slice(0, 1600),
          frames: await Promise.all(page.frames().map(async (frame) => ({ url: frame.url(), text: await frame.locator("body").innerText().catch(() => "") }))),
          resources: resourceResults,
          errors: browserErrors,
          iframeSrc: await page.locator("#preview-poc-viewer").getAttribute("src"),
        };
        process.stderr.write(`VIEWER_DIAGNOSTIC=${JSON.stringify(diagnostic)}\n`);
      }
      assert.ok(pageMax >= 2, `${scenario.templateId}/${scenario.formatId} ${JSON.stringify(mode)} não reconheceu mais de uma página (max=${pageMax}, total=${totalPagesText})`);

      await viewer.locator("#vivliostyle-menu-item_move-first").click();
      await page.waitForTimeout(250);
      const firstPageText = (await viewer.locator("#vivliostyle-viewer-viewport").innerText()).trim();
      assert.match(firstPageText, /A estrada/i, "a primeira página deve exibir conteúdo do primeiro capítulo real");
      const firstPageNumber = await pageNumber.inputValue().catch(() => "1");
      const nextButton = viewer.locator("#vivliostyle-page-navigation-right");
      await nextButton.click();
      let secondPageText = firstPageText;
      let afterNextPage = firstPageNumber;
      for (let attempt = 0; attempt < 15 && secondPageText === firstPageText && afterNextPage === firstPageNumber; attempt++) {
        await page.waitForTimeout(100);
        secondPageText = (await viewer.locator("#vivliostyle-viewer-viewport").innerText()).trim();
        afterNextPage = await pageNumber.inputValue().catch(() => firstPageNumber);
      }
      assert.ok(afterNextPage !== firstPageNumber || secondPageText !== firstPageText, "o controle do Viewer deve navegar para outra página");
      const screenshotPath = path.join(screenshotDirectory, `${scenario.templateId}-${scenario.formatId}-all-${mode.renderAllPages}-spread-${mode.spread}.png`);
      await page.locator("#preview-poc-viewer").screenshot({ path: screenshotPath });

      await viewer.locator("#vivliostyle-menu-item_move-last").click();
      await page.waitForTimeout(250);
      await viewer.locator("#vivliostyle-menu-item_move-first").click();
      await page.waitForTimeout(600);
      const frameEvidence = await Promise.all(page.frames().map(async (frame) => {
        try {
          return await frame.evaluate(() => ({
            url: location.href,
            text: document.body?.innerText?.slice(0, 1000) ?? "",
            images: [...document.images].map((image) => ({ alt: image.alt, width: image.naturalWidth, height: image.naturalHeight, src: image.currentSrc })),
            fontReady: document.fonts?.status,
            family: getComputedStyle(document.body).fontFamily,
            pageBoxes: [...document.querySelectorAll("[data-vivliostyle-page-container], .vivliostyle-page-container, .vivliostyle-page")].slice(0, 4).map((element) => {
              const rect = element.getBoundingClientRect();
              return { width: rect.width, height: rect.height, className: (element as HTMLElement).className };
            }),
          }));
        } catch { return null; }
      }));
      const contentFrames = frameEvidence.filter((item): item is NonNullable<typeof item> => item !== null);
      const allText = contentFrames.map(({ text }) => text).join(" ");
      assert.ok(allText.includes("A estrada"), "o conteúdo do livro real deve aparecer no Viewer");
      const loadedImages = contentFrames.flatMap(({ images }) => images).filter(({ width }) => width > 0);
      assert.ok(loadedImages.some(({ alt }) => alt === "Ilustração local de teste do Viewer"), "a imagem local de teste deve ser carregada");

      const currentResources = resourceResults.slice();
      for (const resource of currentResources) assertLocalUrl(resource.url);
      const docResources = currentResources.filter(({ url }) => url.includes(`/document/${session.token}/`));
      assert.ok(docResources.some(({ url, status }) => url.endsWith("index.html") && status === 200), "HTML protegido deve carregar pelo endpoint Next local");
      assert.ok(docResources.some(({ url, status }) => url.endsWith("publication.css") && status === 200), "CSS editorial deve carregar pelo endpoint Next local");
      assert.ok(docResources.some(({ url, status }) => url.endsWith("fixture.svg") && status === 200), "imagem local deve carregar pelo endpoint Next local");
      assert.ok(docResources.some(({ url, status }) => url.endsWith(".woff2") && status === 200), "fontes do template devem carregar pelo endpoint Next local");

      const elapsedMs = Date.now() - startedAt;
      results.push({
        ...scenario,
        ...mode,
        elapsedMs,
        totalPagesText,
        pageMax,
        navigatedFrom: initialPage,
        navigatedTo: afterNextPage,
        navigationChangedContent: secondPageText !== firstPageText,
        viewerViewport: viewportMetrics,
        jsHeapUsedBytes,
        loadedImages: loadedImages.map(({ alt, width, height }) => ({ alt, width, height })),
        fontFamily: session.fontFamily,
        expectedFontAssets: session.fontAssets.length,
        loadedFontResponses: docResources.filter(({ url, status }) => url.endsWith(".woff2") && status === 200).length,
        frames: contentFrames.length,
        screenshotPath,
      });
      process.stdout.write(`✓ ${scenario.templateId}/${scenario.formatId} renderAllPages=${mode.renderAllPages} spread=${mode.spread}: ${pageMax} páginas, navegação ${initialPage}→${afterNextPage}, ${elapsedMs} ms\n`);
    }
      await page.request.delete(`http://127.0.0.1:3000/api/poc-preview-6a/session/${session.token}`);
  }

  const relevantErrors = browserErrors.filter((message) => !/favicon\.ico|ResizeObserver loop/i.test(message));
  if (relevantErrors.length) process.stderr.write(`CONSOLE_ERROR_DIAGNOSTIC=${JSON.stringify({ relevantErrors, httpFailures })}\n`);
  assert.deepEqual(relevantErrors, [], `erros relevantes do navegador: ${relevantErrors.join(" | ")}`);
  const failedResources = httpFailures.filter(({ url }) => !url.endsWith("/favicon.ico") && !expectedRejectedUrls.has(url));
  assert.deepEqual(failedResources, [], `ativos com resposta de erro: ${JSON.stringify(failedResources)}`);
  const externalRequests = allRequests.filter((url) => {
    try { return !["127.0.0.1:3000", "127.0.0.1:4173"].includes(new URL(url).host); } catch { return false; }
  });
  assert.deepEqual(externalRequests, [], `a POC não deve contatar serviços externos: ${JSON.stringify(externalRequests)}`);
  process.stdout.write(`\nRESULT_JSON=${JSON.stringify({ results, browserErrors, httpFailures, resources: resourceResults.length, requests: allRequests.length, externalRequests })}\n`);
} finally {
  await browser.close();
}
