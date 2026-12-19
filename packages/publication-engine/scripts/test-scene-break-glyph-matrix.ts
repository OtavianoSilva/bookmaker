import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parseTemplateManifest } from "@bookmaker/book-schema";
import { applyBookDesignOverrides, generatePublicationCss, resolveDesign } from "../src/index";
import { createPublicationPackage } from "../src/publication-package";
import { createVivliostyleRunner, VIVLIOSTYLE_VERSION } from "../src/vivliostyle-runner";
import { rasterizePdfPages, resolveFidelityEnvironment, startFidelityAssetServer } from "./fidelity-harness";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const templates = path.join(root, "templates");
const out = await mkdtemp(path.join(os.tmpdir(), "bookmaker-glyph-matrix-"));
const cliRoot = path.join(root, "node_modules", "@vivliostyle", "cli");
const cliMetadata = JSON.parse(await readFile(path.join(cliRoot, "package.json"), "utf8")) as { version: string; bin: string | Record<string, string> };
assert.equal(cliMetadata.version, VIVLIOSTYLE_VERSION);
const bin = typeof cliMetadata.bin === "string" ? cliMetadata.bin : cliMetadata.bin.vivliostyle;
assert.ok(bin);
const run = createVivliostyleRunner({ cliPath: path.resolve(cliRoot, bin) });
const symbols = [
  { id: "asterisks-3", expected: "* * *" },
  { id: "asterisk", expected: "*" },
  { id: "em-dash", expected: "—" },
  { id: "rule", expected: "" },
] as const;
const templateIds = ["classic-novel", "classic-horror", "modern-novel"] as const;
const book = {
  title: "Prova de separador",
  author: "Teste",
  language: "pt-BR",
  sections: [{
    id: "chapter",
    type: "CHAPTER",
    title: "Teste",
    position: 0,
    content: { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "INTRODUCAO" }] },
      { type: "paragraph", content: [{ type: "text", text: "ANTES_DO_SEPARADOR" }] },
      { type: "sceneBreak" },
      { type: "paragraph", content: [{ type: "text", text: "DEPOIS_DO_SEPARADOR" }] },
    ] },
  }],
};

try {
  const env = await resolveFidelityEnvironment();
  const browser = await env.chromium.launch({ headless: true, executablePath: env.browserPath });
  const pdfs = new Map<string, string>();
  const packages = new Map<string, string>();
  const assetServer = await startFidelityAssetServer(env, (key) => packages.get(key), (key) => pdfs.get(key));
  try {
    for (const templateId of templateIds) {
      const templateDir = path.join(templates, templateId);
      const manifest = parseTemplateManifest(JSON.parse(await readFile(path.join(templateDir, "template.json"), "utf8")) as unknown);
      const themeCss = await readFile(path.join(templateDir, "theme.css"), "utf8");
      const base = resolveDesign({ manifest, themeCss, formatId: "A5" });
      for (const symbol of symbols) {
        const key = `${templateId}-${symbol.id}`;
        const design = applyBookDesignOverrides(base, { elements: { sceneBreak: { symbol: symbol.id } } });
        const css = generatePublicationCss(design);
        assert.equal(css.success, true);
        if (!css.success) throw new Error(css.error);
        const pack = await createPublicationPackage({ book, design, outputRoot: out, fontSourceDirectory: path.join(templates, "fonts") });
        const html = await readFile(pack.htmlPath, "utf8");
        assert.ok(html.indexOf("ANTES_DO_SEPARADOR") < html.indexOf("class=\"scene-break\"") && html.indexOf("class=\"scene-break\"") < html.indexOf("DEPOIS_DO_SEPARADOR"), `${templateId}/${symbol.id}: HTML order`);
        if (symbol.id === "rule") {
          assert.match(html, /<hr class="scene-break"/);
        }
        const pdfPath = path.join(pack.directory, "book.pdf");
        await run({ inputFile: pack.htmlPath, outputFile: pdfPath, cwd: pack.directory, timeoutMs: 180_000, browserPath: process.env.BOOKMAKER_BROWSER_PATH });
        const pdf = await readFile(pdfPath);
        pdfs.set(key, pdfPath);
        packages.set(key, pack.directory);
        const task = getDocument({ data: new Uint8Array(pdf) });
        const parsed = await task.promise;
        let raw = "";
        const markerPositions: Array<{ text: string; x: number; y: number; width: number; page: number }> = [];
        for (let pageNo = 1; pageNo <= parsed.numPages; pageNo++) {
          const page = await parsed.getPage(pageNo);
          const content = await page.getTextContent();
          raw += content.items.flatMap((item) => "str" in item ? [item.str] : []).join(" ") + "\n";
          for (const item of content.items) if ("str" in item && (item.str.includes("ANTES_DO_SEPARADOR") || item.str.includes("DEPOIS_DO_SEPARADOR"))) {
            markerPositions.push({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, page: pageNo });
          }
        }
        const normalized = raw.replace(/\s+/g, " ").trim();
        assert.ok(normalized.includes("ANTES_DO_SEPARADOR"), `${templateId}/${symbol.id}: texto cru extraído sem marcador anterior: ${JSON.stringify(raw)}`);
        assert.ok(normalized.includes("DEPOIS_DO_SEPARADOR"), `${templateId}/${symbol.id}: texto cru extraído sem marcador posterior: ${JSON.stringify(raw)}`);
        assert.ok(normalized.indexOf("ANTES_DO_SEPARADOR") < normalized.indexOf("DEPOIS_DO_SEPARADOR"), `${templateId}/${symbol.id}: ordem dos marcadores; extração=${JSON.stringify(raw)}`);
        if (symbol.expected) {
          const before = normalized.indexOf("ANTES_DO_SEPARADOR");
          const after = normalized.indexOf("DEPOIS_DO_SEPARADOR");
          const between = normalized.slice(before, after);
          assert.ok(between.includes(symbol.expected), `${templateId}/${symbol.id}: glifo ausente na extração; esperado=${JSON.stringify(symbol.expected)}; cru=${JSON.stringify(raw)}`);
        }

        assert.equal(markerPositions.length, 2, `${templateId}/${symbol.id}: marcadores devem ter coordenadas PDF: ${JSON.stringify(markerPositions)}`);
        assert.ok(Math.abs(markerPositions[0]!.y - markerPositions[1]!.y) < 120, `${templateId}/${symbol.id}: marcadores inesperadamente distantes na paginação`);
        const rasterPages = await rasterizePdfPages({ browser, origin: assetServer.origin, publicationKey: key, targetWidth: 740, viewport: { width: 800, height: 1000 } });
        assert.equal(rasterPages.length, parsed.numPages);
        const markerPage = markerPositions[0]!.page;
        assert.equal(markerPositions[1]!.page, markerPage, `${templateId}/${symbol.id}: conteúdo ao redor deve permanecer na mesma página`);
        const pageSize = (await (await parsed.getPage(markerPage)).getViewport({ scale: 1 }));
        const raster = rasterPages[markerPage - 1]!;
        const sceneY = ((pageSize.height - (markerPositions[0]!.y + markerPositions[1]!.y) / 2) / pageSize.height) * raster.height;
        const sceneX = raster.width / 2;
        const metrics = await browser.newPage({ viewport: { width: 800, height: 1000 } });
        const ink = await metrics.evaluate(async ({ dataUrl, x, y }) => {
          const image = new Image(); image.src = dataUrl; await image.decode();
          const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0);
          const left = Math.max(0, Math.floor(x - 90)); const top = Math.max(0, Math.floor(y - 18));
          const width = Math.min(canvas.width - left, 180); const height = Math.min(canvas.height - top, 36);
          const pixels = context.getImageData(left, top, width, height).data;
          let dark = 0; for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! < 180 && pixels[i + 1]! < 180 && pixels[i + 2]! < 180) dark++;
          return dark;
        }, { dataUrl: raster.dataUrl, x: sceneX, y: sceneY });
        assert.ok(ink > 0, `${templateId}/${symbol.id}: rasterização PDF sem tinta na região estimada do separador`);
        const extractedSymbol = symbol.expected ? normalized.indexOf(symbol.expected) : -1;
        if (symbol.expected) {
          const pageItems = (await (await parsed.getPage(markerPage)).getTextContent()).items;
          const markerTop = Math.max(markerPositions[0]!.y, markerPositions[1]!.y);
          const markerBottom = Math.min(markerPositions[0]!.y, markerPositions[1]!.y);
          const glyphNeedle = symbol.id === "em-dash" ? symbol.expected : "*";
          const glyphItems = pageItems.filter((item) => "str" in item && item.str.includes(glyphNeedle) && item.transform[5] <= markerTop && item.transform[5] >= markerBottom);
          assert.ok(glyphItems.length > 0, `${templateId}/${symbol.id}: itens de glifo ausentes na extração para centralização`);
          const glyphLeft = Math.min(...glyphItems.map((item) => item.transform[4]));
          const glyphRight = Math.max(...glyphItems.map((item) => item.transform[4] + item.width));
          const xCenter = (glyphLeft + glyphRight) / 2;
          assert.ok(Math.abs(xCenter - pageSize.width / 2) < 18, `${templateId}/${symbol.id}: glifo fora do centro da página (${xCenter} vs ${pageSize.width / 2})`);
        } else {
          const measurePage = await browser.newPage({ viewport: { width: 900, height: 1200 } });
          await measurePage.goto(`file:///${pack.htmlPath.replaceAll("\\", "/")}`);
          await measurePage.emulateMedia({ media: "print" });
          const measure = await measurePage.locator("hr.scene-break").evaluate((node) => {
            const element = node as HTMLElement; const rect = element.getBoundingClientRect(); const style = getComputedStyle(element);
            return { width: rect.width, height: rect.height, borderTop: style.borderTopWidth, borderBottom: style.borderBottomWidth, borderTopStyle: style.borderTopStyle, borderBottomStyle: style.borderBottomStyle, align: style.textAlign };
          });
          assert.ok(measure.width > 0 && measure.height > 0 && ((parseFloat(measure.borderTop) > 0 && measure.borderTopStyle !== "none") || (parseFloat(measure.borderBottom) > 0 && measure.borderBottomStyle !== "none")), `${templateId}/rule: régua sem geometria/borda no HTML de impressão: ${JSON.stringify(measure)}`);
          await measurePage.close();
        }
        process.stdout.write(`OK ${templateId} / ${symbol.id}: raw=${JSON.stringify(raw.trim())}; PDF raster ink=${ink}; glyphExtracted=${extractedSymbol >= 0}\n`);
        await metrics.close();
        await task.destroy();
        await rm(pack.directory, { recursive: true, force: true });
        pdfs.delete(key); packages.delete(key);
      }
    }
  } finally { await new Promise<void>((resolve, reject) => assetServer.server.close((error) => error ? reject(error) : resolve())); await browser.close(); }
  process.stdout.write("✓ matriz de separadores: 12/12 casos\n");
} finally { await rm(out, { recursive: true, force: true }); }
