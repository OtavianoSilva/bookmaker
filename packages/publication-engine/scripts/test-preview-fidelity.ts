import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BOOK_FORMATS, type BookFormatId, type BookTemplateId, parseTemplateManifest } from "@bookmaker/book-schema";
import { compareFidelity, type FidelityObservation } from "../src/fidelity";
import { applyBookDesignOverrides, resolveDesign } from "../src/index";
import { createPublicationPackage } from "../src/publication-package";
import { createVivliostyleRunner } from "../src/vivliostyle-runner";
import {
  capturePdfObservation,
  captureViewer,
  compareVisualPages,
  createFixturePng,
  digestDirectory,
  listPackageFiles,
  rasterizePdfPages,
  resolveFidelityEnvironment,
  sha256,
  sha256Bytes,
  stableJson,
  startFidelityAssetServer,
} from "./fidelity-harness";
import { validatePdfBuffer } from "./pdf-validation";

type FidelityScenario = {
  templateId: BookTemplateId;
  formatId: BookFormatId;
  fixtureImageName: string;
  imageVariant: "landscape" | "portrait-plate";
  imageSentinel: string;
  chapterExpectations: Array<{ title: string; marker: string }>;
  footnoteTexts: string[];
  book: {
    title: string;
    subtitle: string;
    author: string;
    language: string;
    sections: Array<{ id: string; type: string; title: string; position: number; content: unknown }>;
  };
};

const scenarios: FidelityScenario[] = [
  {
    templateId: "classic-novel",
    formatId: "A4",
    fixtureImageName: "fixture.png",
    imageVariant: "landscape",
    imageSentinel: "https://fixture.invalid/bookmaker-6b3-illustration.png",
    chapterExpectations: [
      { title: "Capítulo 1 — O sinal na trilha", marker: "FIDELIDADE_6B3_CAPITULO_01" },
      { title: "Capítulo 2 — A estação vazia", marker: "FIDELIDADE_6B3_CAPITULO_02" },
    ],
    footnoteTexts: ["Registro de prova de nota de rodapé."],
    book: {
      title: "A trilha da estação — Fixture de fidelidade",
      subtitle: "Composição local e reproduzível",
      author: "Bookmaker — ensaio editorial",
      language: "pt-BR",
      sections: [
        { id: "title", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [] } },
        { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário", position: 1, content: { type: "doc", content: [] } },
        ...[
          { title: "Capítulo 1 — O sinal na trilha", marker: "FIDELIDADE_6B3_CAPITULO_01" },
          { title: "Capítulo 2 — A estação vazia", marker: "FIDELIDADE_6B3_CAPITULO_02" },
        ].map((chapter, index) => ({
          id: `chapter-${index + 1}`,
          type: "CHAPTER",
          title: chapter.title,
          position: index + 2,
          content: {
            type: "doc",
            content: [
              { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: index === 0 ? "A trilha" : "A estação" }] },
              ...(index === 0 ? [{ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Referência secundária" }] }] : []),
              {
                type: "paragraph",
                content: [{
                  type: "text",
                  text: `Marcador ${chapter.marker} — A luz atravessou as árvores e revelou o caminho antigo. ` + "A narradora guardou o mapa e seguiu em silêncio. ".repeat(5),
                }],
              },
              ...(index === 0 ? [
                { type: "paragraph", content: [{ type: "text", text: "— A luz ainda está acesa?" }] },
                { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "A trilha terminava diante da estação antiga." }] }] },
                { type: "paragraph", content: [{ type: "image", attrs: { src: "https://fixture.invalid/bookmaker-6b3-illustration.png", alt: "Ilustração local da trilha" } }] },
                { type: "sceneBreak" },
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "A porta da estação rangeu antes do amanhecer." },
                    { type: "footnote", attrs: { text: "Registro de prova de nota de rodapé." } },
                  ],
                },
              ] : []),
              ...Array.from({ length: 8 }, () => ({
                type: "paragraph",
                content: [{ type: "text", text: "A estação permanecia vazia enquanto a névoa cobria os trilhos. ".repeat(3) }],
              })),
            ],
          },
        })),
      ],
    },
  },
  {
    templateId: "classic-horror",
    formatId: "A5",
    fixtureImageName: "plate.png",
    imageVariant: "portrait-plate",
    imageSentinel: "https://fixture.invalid/bookmaker-6b3-horror-plate.png",
    chapterExpectations: [
      { title: "Capítulo 1 — O casarão na névoa", marker: "HORROR_6B3_CAPITULO_01" },
      { title: "Capítulo 2 — A escadaria fechada", marker: "HORROR_6B3_CAPITULO_02" },
      { title: "Capítulo 3 — O retrato da galeria", marker: "HORROR_6B3_CAPITULO_03" },
    ],
    footnoteTexts: ["Nota histórica sobre o relógio de pêndulo."],
    book: {
      title: "O casarão das sombras",
      subtitle: "Crônicas de vigília",
      author: "Bookmaker — ensaio editorial",
      language: "pt-BR",
      sections: [
        { id: "title", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [] } },
        { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário", position: 1, content: { type: "doc", content: [] } },
        {
          id: "epigraph",
          type: "EPIGRAPH",
          title: "Epígrafe",
          position: 2,
          content: {
            type: "doc",
            content: [{ type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Nenhuma porta trancada impede a memória de voltar." }] }] }],
          },
        },
        ...[
          { title: "Capítulo 1 — O casarão na névoa", marker: "HORROR_6B3_CAPITULO_01" },
          { title: "Capítulo 2 — A escadaria fechada", marker: "HORROR_6B3_CAPITULO_02" },
          { title: "Capítulo 3 — O retrato da galeria", marker: "HORROR_6B3_CAPITULO_03" },
        ].map((chapter, index) => ({
          id: `chapter-${index + 1}`,
          type: "CHAPTER",
          title: chapter.title,
          position: index + 3,
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{
                  type: "text",
                  text: `Marcador ${chapter.marker} — O vento percorreu os corredores antigos enquanto as velas oscilavam. ` + "Os retratos pareciam acompanhar cada passo na madeira fria. ".repeat(3),
                }],
              },
              ...(index === 0 ? [
                { type: "paragraph", content: [{ type: "text", text: "— Quem apagou as lanternas do saguão?", marks: [{ type: "italic" }] }] },
                { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "O registro da vigília mencionava três chaves perdidas." }] }] },
                {
                  type: "bulletList",
                  content: [
                    { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Chave de ferro da adega" }] }] },
                    { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Chave de bronze do sótão" }] }] },
                  ],
                },
                { type: "paragraph", content: [{ type: "image", attrs: { src: "https://fixture.invalid/bookmaker-6b3-horror-plate.png", alt: "Gravura do casarão" } }] },
                { type: "sceneBreak" },
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "O relógio parou exatamente à meia-noite." },
                    { type: "footnote", attrs: { text: "Nota histórica sobre o relógio de pêndulo." } },
                  ],
                },
              ] : []),
              ...Array.from({ length: 5 }, () => ({
                type: "paragraph",
                content: [{ type: "text", text: "A chuva batia contra as janelas altas da biblioteca silenciosa. ".repeat(2) }],
              })),
            ],
          },
        })),
      ],
    },
  },
];

const env = await resolveFidelityEnvironment();
const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "bookmaker-fidelity-6b3-"));
const artifactDirectory = path.resolve(env.repoDirectory, process.env.BOOKMAKER_FIDELITY_ARTIFACT_DIR ?? "artifacts/preview-fidelity");
const fontDirectory = path.join(env.repoDirectory, "templates", "fonts");
const viewport = { width: 1440, height: 1250 };
const renderConfig = {
  viewer: "renderAllPages=true;spread=false;zoom=auto",
  viewportWidthPx: viewport.width,
  viewportHeightPx: viewport.height,
  deviceScaleFactor: 1,
  pdf: "allowScripts=false",
};

const publicationDirectories = new Map<string, string>();
const pdfPaths = new Map<string, string>();
let server: Awaited<ReturnType<typeof startFidelityAssetServer>>["server"] | undefined;
let browser: Awaited<ReturnType<typeof env.chromium.launch>> | undefined;

type ScenarioSummary = {
  templateId: string;
  formatId: string;
  publicationId: string;
  revisionIdentity: string;
  packageDigest: string;
  renderedPdfSha256: string | null;
  viewerPages: number;
  pdfPages: number;
  verdict: "pass" | "fail";
  checks: Array<{ name: string; severity: "critical" | "major"; verdict: "pass" | "fail"; detail: string }>;
  divergences: string[];
  visualSummary: Array<{
    pageNumber: number;
    changedPixelRatio: number;
    significantChangedRatio: number;
    meanAbsoluteChannelError: number;
    foregroundIntersectionOverUnion: number;
    dilatedForegroundMinRecallR1: number;
    dilatedForegroundMinRecallR2: number;
    band: string;
  }>;
  captures: Array<{ renderer: string; pageNumber: number; screenshot: string }>;
  reportFile: string;
  error: string | null;
};

const summaries: ScenarioSummary[] = [];
let summaryWritten = false;
let setupError: string | null = null;

try {
  await mkdir(artifactDirectory, { recursive: true });
  const started = await startFidelityAssetServer(
    env,
    (key) => publicationDirectories.get(key),
    (key) => pdfPaths.get(key),
  );
  server = started.server;
  const origin = started.origin;
  browser = await env.chromium.launch({ headless: true, executablePath: env.browserPath });
  const versions = { ...env.versions, browser: browser.version() };

  for (const scenario of scenarios) {
    const pairKey = `${scenario.templateId}-${scenario.formatId}`;
    const reportFile = `${pairKey}-report.json`;
    const format = BOOK_FORMATS.find((item) => item.id === scenario.formatId);
    assert.ok(format, `formato ${scenario.formatId} deve existir no schema do Bookmaker`);

    let publicationId = `fixture-${pairKey}-pending`;
    let revisionIdentity = "";
    let packageDigestBefore = "";
    let renderedPdfSha256: string | null = null;
    let viewerPagesCount = 0;
    let pdfPagesCount = 0;
    let checks: ScenarioSummary["checks"] = [];
    let divergences: string[] = [];
    let visualSummary: ScenarioSummary["visualSummary"] = [];
    let captures: ScenarioSummary["captures"] = [];
    let errorText: string | null = null;
    const partialReport: Record<string, unknown> = {
      schemaVersion: 2,
      templateId: scenario.templateId,
      formatId: scenario.formatId,
      renderConfig,
      versions,
    };

    try {
      const templateDirectory = path.join(env.repoDirectory, "templates", scenario.templateId);
      const [manifestText, themeCss] = await Promise.all([
        readFile(path.join(templateDirectory, "template.json"), "utf8"),
        readFile(path.join(templateDirectory, "theme.css"), "utf8"),
      ]);
      const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
      assert.ok(manifest.supportedFormats.includes(scenario.formatId));
      const resolvedDesign = resolveDesign({ manifest, themeCss, formatId: scenario.formatId });
      const design = scenario.templateId === "classic-novel" && scenario.formatId === "A4"
        ? applyBookDesignOverrides(resolvedDesign, {
          headings: {
            h1: { family: "Lora", sizePt: 18, weight: 700, case: "uppercase", trackingEm: 0.1, alignment: "center", spaceBeforeEm: 1.3, spaceAfterEm: 0.7, color: "#123456" },
            h2: { family: "Montserrat", sizePt: 20, weight: 600, case: "none", trackingEm: 0.05, alignment: "right", spaceBeforeEm: 0.4, spaceAfterEm: 1.2, color: "#654321" },
            h3: { family: "Cormorant Garamond", sizePt: 14, weight: 400, case: "none", trackingEm: -0.05, alignment: "left", spaceBeforeEm: 0.5, spaceAfterEm: 0.6, color: "#abcdef" },
          },
          elements: {
            sceneBreak: { symbol: "em-dash" },
            dropCap: { enabled: false },
            quote: { indentEm: 1.25, color: "#123456", alignment: "right" },
            dialogue: { indentEm: 0.75, color: "#654321", alignment: "center" },
          },
        })
        : resolvedDesign;
      const pkg = await createPublicationPackage({
        book: scenario.book,
        design,
        outputRoot: outputDirectory,
        fontSourceDirectory: fontDirectory,
      });
      const publicationDirectory = pkg.directory;
      publicationDirectories.set(pairKey, publicationDirectory);

      let html = await readFile(pkg.htmlPath, "utf8");
      if (pairKey === "classic-novel/A4") {
        assert.match(html, /<blockquote[^>]*style="[^"]*margin-left:1\.25em[^"]*margin-right:1\.25em[^"]*color:#123456[^"]*text-align:right/s, "HTML do pacote aplica citação somente ao blockquote");
        assert.match(html, /class="dialogue"[^>]*style="[^"]*margin-left:0\.75em[^"]*margin-right:0\.75em[^"]*color:#654321[^"]*text-align:center/s, "HTML do pacote aplica diálogo somente ao parágrafo semântico");
        assert.ok(html.includes("A trilha terminava diante da estação antiga.") && html.includes("A luz ainda está acesa?"), "o par de fidelity contém elementos reais de citação e diálogo");
      }
      if (pairKey === "classic-novel/A4") assert.match(html, /<p class="scene-break"[^>]*>—<\/p>/, "HTML do pacote deve publicar o separador sobrescrito");
      assert.ok(html.includes(scenario.imageSentinel), "fixture deve conter exatamente a imagem editorial serializada");
      html = html.replace(scenario.imageSentinel, `./${scenario.fixtureImageName}`);
      assert.doesNotMatch(html, /(?:src|href)\s*=\s*["']https?:\/\//iu, "fixture HTML deve referenciar somente recursos locais");
      assert.doesNotMatch(themeCss, /url\(\s*["']?https?:\/\//iu, "CSS do template não pode requisitar recursos externos");
      await writeFile(pkg.htmlPath, html, "utf8");
      await writeFile(path.join(publicationDirectory, scenario.fixtureImageName), createFixturePng(scenario.imageVariant));

      revisionIdentity = sha256(stableJson({ book: scenario.book, design }));
      packageDigestBefore = await digestDirectory(publicationDirectory);
      publicationId = `fixture-${scenario.templateId}-${scenario.formatId}-${packageDigestBefore}`;
      const shared = {
        publicationId,
        revisionIdentity,
        packageDigest: packageDigestBefore,
        templateId: scenario.templateId,
        formatId: scenario.formatId,
        renderConfig,
        versions,
      };
      partialReport.identity = shared;
      partialReport.packageFiles = await Promise.all(
        (await listPackageFiles(publicationDirectory))
          .filter((file) => !file.endsWith(".pdf"))
          .sort()
          .map(async (file) => ({ path: file, sha256: sha256Bytes(await readFile(path.join(publicationDirectory, file))) })),
      );

      const pdfPath = path.join(publicationDirectory, "book.pdf");
      pdfPaths.set(pairKey, pdfPath);
      await createVivliostyleRunner({ cliPath: env.cliPath })({
        inputFile: pkg.htmlPath,
        outputFile: pdfPath,
        cwd: publicationDirectory,
        timeoutMs: 180_000,
        browserPath: env.browserPath,
      });
      const pdfBytes = await readFile(pdfPath);
      renderedPdfSha256 = sha256Bytes(pdfBytes);
      await writeFile(path.join(artifactDirectory, `${pairKey}.pdf`), pdfBytes);
      const packageDigestAfterPdf = await digestDirectory(publicationDirectory);
      assert.equal(packageDigestAfterPdf, packageDigestBefore, "CLI não pode alterar o pacote-base durante a renderização");

      const expectedFontFamily = design.typography.family.split(",", 1)[0]!.trim();
      const pdfValidation = await validatePdfBuffer(pdfBytes, {
        widthMm: design.widthMm,
        heightMm: design.heightMm,
        expectedFontFamily,
        chapters: scenario.chapterExpectations,
      });
      const pdfMetrics = await capturePdfObservation(
        pdfBytes,
        design.widthMm,
        design.heightMm,
        expectedFontFamily,
        scenario.fixtureImageName,
      );
      if (pairKey === "classic-novel/A4") assert.ok(pdfMetrics.pages.some(({ text }) => text.includes("—")), "PDF real deve preservar o glifo de travessão do separador");
      pdfPagesCount = pdfMetrics.pages.length;
      await writeFile(path.join(artifactDirectory, `${pairKey}-pdf-pages.json`), `${JSON.stringify(pdfMetrics.pages, null, 2)}\n`, "utf8");

      const viewerCapture = await captureViewer({ browser, origin, publicationKey: pairKey, viewport });
      viewerPagesCount = viewerCapture.observation.pages.length;
      await writeFile(path.join(artifactDirectory, `${pairKey}-viewer-viewport-page-1.png`), viewerCapture.viewportPage1Buffer);
      await Promise.all(viewerCapture.pageCaptures.map((capture) => writeFile(
        path.join(artifactDirectory, `${pairKey}-viewer-page-${capture.pageNumber}.png`),
        Buffer.from(capture.dataUrl.split(",")[1]!, "base64"),
      )));

      const pdfRaster = await rasterizePdfPages({
        browser,
        origin,
        publicationKey: pairKey,
        targetWidth: viewerCapture.pagePositions[0]!.boundsCssPx.width,
        viewport,
      });
      await Promise.all(pdfRaster.map((raster) => writeFile(
        path.join(artifactDirectory, `${pairKey}-pdf-page-${raster.pageNumber}.png`),
        Buffer.from(raster.dataUrl.split(",")[1]!, "base64"),
      )));

      const visualComparison = await compareVisualPages({
        browser,
        origin,
        leftPages: viewerCapture.pageCaptures,
        rightPages: pdfRaster,
        viewport,
      });
      await Promise.all(visualComparison.map((visual) => writeFile(
        path.join(artifactDirectory, `${pairKey}-diff-page-${visual.pageNumber}.png`),
        Buffer.from(visual.diffDataUrl.split(",")[1]!, "base64"),
      )));

      const packageDigestFinal = await digestDirectory(publicationDirectory);
      assert.equal(packageDigestFinal, packageDigestBefore, "o pacote deve permanecer byte a byte idêntico após ambas as medições");

      const viewerObservation: FidelityObservation = {
        ...shared,
        renderer: "viewer",
        pages: viewerCapture.observation.pages,
        loadedFonts: viewerCapture.observation.loadedFonts,
        loadedImages: viewerCapture.observation.loadedImages,
        tocEntries: viewerCapture.observation.tocEntries,
        chapterFolios: viewerCapture.observation.chapterFolios,
      };
      const pdfObservation: FidelityObservation = {
        ...shared,
        renderer: "pdf",
        pages: pdfMetrics.pages,
        loadedFonts: pdfMetrics.loadedFonts,
        loadedImages: pdfMetrics.loadedImages,
        tocEntries: pdfValidation.chapterPages.map(({ title, tocPage }) => ({ title, page: tocPage })),
        chapterFolios: pdfValidation.chapterPages.map(({ title, physicalPage, printedPage }) => ({ title, physicalPage, printedPage })),
      };
      const comparison = compareFidelity(viewerObservation, pdfObservation, {
        footnoteTexts: scenario.footnoteTexts,
        tocTitles: scenario.chapterExpectations.map(({ title }) => title),
      });
      checks = comparison.checks;
      divergences = comparison.checks.filter((check) => check.verdict === "fail").map((check) => `${check.name}: ${check.detail}`);

      captures = [
        ...viewerCapture.pageCaptures.map(({ pageNumber }) => ({ renderer: "viewer", pageNumber, screenshot: `${pairKey}-viewer-page-${pageNumber}.png` })),
        { renderer: "viewer-viewport", pageNumber: 1, screenshot: `${pairKey}-viewer-viewport-page-1.png` },
        ...pdfRaster.map(({ pageNumber }) => ({ renderer: "pdf", pageNumber, screenshot: `${pairKey}-pdf-page-${pageNumber}.png` })),
        ...visualComparison.map((visual) => ({ renderer: "difference", pageNumber: visual.pageNumber, screenshot: `${pairKey}-diff-page-${visual.pageNumber}.png` })),
      ];
      visualSummary = visualComparison.map((visual) => ({
        pageNumber: visual.pageNumber,
        changedPixelRatio: visual.changedPixelRatio,
        significantChangedRatio: visual.significantChangedRatio,
        meanAbsoluteChannelError: visual.meanAbsoluteChannelError,
        foregroundIntersectionOverUnion: visual.foregroundIntersectionOverUnion,
        dilatedForegroundMinRecallR1: visual.dilatedForegroundMinRecallR1,
        dilatedForegroundMinRecallR2: visual.dilatedForegroundMinRecallR2,
        band: visual.classification.band,
      }));

      Object.assign(partialReport, {
        viewer: viewerObservation,
        viewerUi: viewerCapture.viewerUi,
        viewerPagePositions: viewerCapture.pagePositions,
        pdf: pdfObservation,
        pdfValidation,
        renderedPdfSha256,
        viewerResourceEvidence: viewerCapture.viewerResourceEvidence,
        localResponses: viewerCapture.publicationResponses,
        failedResponses: viewerCapture.failedLocalResponses,
        browserErrors: viewerCapture.browserErrors,
        comparison,
        captures,
        visualComparison: visualComparison.map((visual) => ({
          pageNumber: visual.pageNumber,
          dimensions: visual.dimensions,
          changedPixelRatio: visual.changedPixelRatio,
          significantChangedRatio: visual.significantChangedRatio,
          meanAbsoluteChannelError: visual.meanAbsoluteChannelError,
          foregroundIntersectionOverUnion: visual.foregroundIntersectionOverUnion,
          dilatedForegroundMinRecallR1: visual.dilatedForegroundMinRecallR1,
          dilatedForegroundMinRecallR2: visual.dilatedForegroundMinRecallR2,
          classification: visual.classification,
          threshold: visual.threshold,
        })),
        calibrationReference: {
          intraRendererNoise: { changedPixelRatio: 0, significantChangedRatio: 0, dilatedForegroundMinRecallR2: 1 },
          baselineAntialiasingRange: { significantChangedRatioMaxObserved: 0.00048, maeMaxObserved: 0.1559, dilatedForegroundMinRecallR2MinObserved: 1 },
          limitation: "Classificação visual calibrada em Chromium headless + PDF.js locais; mantida como diagnóstico até observar estabilidade entre sistemas no CI.",
        },
        externalRequests: viewerCapture.externalRequests,
        networkPolicy: { browser: "somente loopback", packageAssetReferences: "somente locais", externalRequestsObserved: viewerCapture.externalRequests.length },
      });

      assert.equal(comparison.verdict, "pass", JSON.stringify(comparison, null, 2));
    } catch (error) {
      errorText = error instanceof Error ? error.stack ?? error.message : String(error);
      partialReport.error = errorText;
      if (divergences.length === 0) divergences = [error instanceof Error ? error.message : String(error)];
    } finally {
      await writeFile(path.join(artifactDirectory, reportFile), `${JSON.stringify(partialReport, null, 2)}\n`, "utf8");
      const verdict: "pass" | "fail" = errorText === null && checks.length > 0 && checks.every((check) => check.verdict === "pass") ? "pass" : "fail";
      summaries.push({
        templateId: scenario.templateId,
        formatId: scenario.formatId,
        publicationId,
        revisionIdentity,
        packageDigest: packageDigestBefore,
        renderedPdfSha256,
        viewerPages: viewerPagesCount,
        pdfPages: pdfPagesCount,
        verdict,
        checks,
        divergences,
        visualSummary,
        captures,
        reportFile,
        error: errorText,
      });
    }
  }

  const overallVerdict = summaries.every((item) => item.verdict === "pass") ? "pass" : "fail";
  const summaryPayload = {
    schemaVersion: 1,
    verdict: overallVerdict,
    renderConfig,
    versions,
    pairs: summaries,
  };
  await writeFile(path.join(artifactDirectory, "summary.json"), `${JSON.stringify(summaryPayload, null, 2)}\n`, "utf8");
  await writeFile(path.join(artifactDirectory, "summary.md"), renderSummaryMarkdown(summaryPayload), "utf8");
  summaryWritten = true;

  for (const item of summaries) {
    process.stdout.write(`FIDELITY_REPORT=${JSON.stringify({
      templateId: item.templateId,
      formatId: item.formatId,
      publicationId: item.publicationId,
      revisionIdentity: item.revisionIdentity,
      packageDigest: item.packageDigest,
      viewerPages: item.viewerPages,
      pdfPages: item.pdfPages,
      verdict: item.verdict,
      checks: item.checks,
      visualSummary: item.visualSummary,
    })}\n`);
  }

  const failed = summaries.filter((item) => item.verdict === "fail");
  assert.equal(failed.length, 0, failed.map((item) => `${item.templateId}/${item.formatId}: ${item.error ?? item.divergences.join("; ")}`).join("\n"));
} catch (error) {
  setupError = error instanceof Error ? error.stack ?? error.message : String(error);
  throw error;
} finally {
  if (!summaryWritten) {
    const fallbackSummary = {
      schemaVersion: 1,
      verdict: "fail",
      renderConfig,
      versions: env.versions,
      setupError,
      pairs: summaries,
    };
    await mkdir(artifactDirectory, { recursive: true });
    await writeFile(path.join(artifactDirectory, "summary.json"), `${JSON.stringify(fallbackSummary, null, 2)}\n`, "utf8");
    await writeFile(path.join(artifactDirectory, "summary.md"), `# Relatório de fidelidade Preview × PDF\n\n- **Veredito geral:** FAIL\n- **Erro de inicialização/execução:** ${setupError ?? "desconhecido"}\n`, "utf8");
  }
  await browser?.close();
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  await rm(outputDirectory, { recursive: true, force: true });
}

function renderSummaryMarkdown(summary: {
  verdict: string;
  renderConfig: Record<string, string | number | boolean>;
  versions: Record<string, string>;
  pairs: ScenarioSummary[];
}): string {
  const lines = [
    "# Relatório de fidelidade Preview (Vivliostyle Viewer) × PDF (Pipeline 5D)",
    "",
    `- **Veredito geral:** ${summary.verdict.toUpperCase()}`,
    `- **Configuração de renderização:** \`${JSON.stringify(summary.renderConfig)}\``,
    `- **Versões:** ${Object.entries(summary.versions).map(([key, value]) => `${key}=\`${value}\``).join(", ")}`,
    "",
    "| Template | Formato | Páginas (Viewer/PDF) | Veredito | Hash do pacote | Revisão |",
    "|---|---|---|---|---|---|",
    ...summary.pairs.map((pair) => `| ${pair.templateId} | ${pair.formatId} | ${pair.viewerPages}/${pair.pdfPages} | ${pair.verdict.toUpperCase()} | \`${pair.packageDigest.slice(0, 12)}\` | \`${pair.revisionIdentity.slice(0, 12)}\` |`),
  ];

  for (const pair of summary.pairs) {
    lines.push("", `## ${pair.templateId} / ${pair.formatId}`, "");
    lines.push(`- **Publicação:** \`${pair.publicationId}\``);
    lines.push(`- **Digest do pacote:** \`${pair.packageDigest}\``);
    lines.push(`- **SHA-256 PDF:** \`${pair.renderedPdfSha256 ?? "não gerado"}\``);
    lines.push(`- **Relatório JSON:** \`${pair.reportFile}\``);
    if (pair.divergences.length > 0) {
      lines.push(`- **Divergências:** ${pair.divergences.join(" | ")}`);
    }
    if (pair.checks.length > 0) {
      lines.push("", "| Critério | Severidade | Resultado | Detalhe |", "|---|---|---|---|");
      for (const check of pair.checks) {
        lines.push(`| ${check.name} | ${check.severity} | ${check.verdict.toUpperCase()} | ${check.detail} |`);
      }
    }
    if (pair.visualSummary.length > 0) {
      lines.push("", "| Página | Δ pixels (>0) | Δ significativo (>32) | MAE | IoU estrito | Recall dilatado r=2 | Faixa diagnóstica |", "|---|---|---|---|---|---|---|");
      for (const page of pair.visualSummary) {
        lines.push(`| ${page.pageNumber} | ${(page.changedPixelRatio * 100).toFixed(3)}% | ${(page.significantChangedRatio * 100).toFixed(4)}% | ${page.meanAbsoluteChannelError.toFixed(4)} | ${page.foregroundIntersectionOverUnion.toFixed(4)} | ${page.dilatedForegroundMinRecallR2.toFixed(4)} | ${page.band} |`);
      }
    }
    if (pair.captures.length > 0) {
      lines.push("", `- **Capturas:** ${pair.captures.map((c) => `\`${c.screenshot}\``).join(", ")}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
