import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseTemplateManifest } from "@bookmaker/book-schema";
import { resolveDesign } from "../src/index";
import { createPublicationPackage } from "../src/publication-package";
import { createVivliostyleRunner } from "../src/vivliostyle-runner";
import {
  captureViewer,
  compareVisualPages,
  createFixturePng,
  rasterizePdfPages,
  resolveFidelityEnvironment,
  sha256Bytes,
  startFidelityAssetServer,
} from "./fidelity-harness";

const env = await resolveFidelityEnvironment();
const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "bookmaker-fidelity-cal-"));
const artifactDirectory = path.resolve(env.repoDirectory, process.env.BOOKMAKER_FIDELITY_ARTIFACT_DIR ?? "artifacts/preview-fidelity");
const fontDirectory = path.join(env.repoDirectory, "templates", "fonts");
const viewport = { width: 1440, height: 1250 };

const templateId = "classic-novel";
const formatId = "A4";
const imageSentinel = "https://fixture.invalid/bookmaker-6b3-illustration.png";
const fixtureImageName = "fixture.png";

function makeBook(options: { extraWord?: boolean; omitImage?: boolean } = {}) {
  return {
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
            {
              type: "paragraph",
              content: [{
                type: "text",
                text: `Marcador ${chapter.marker} — A luz atravessou as árvores e revelou o caminho antigo.${options.extraWord && index === 0 ? " Uma palavra adicional desloca a quebra desta linha." : ""} ` + "A narradora guardou o mapa e seguiu em silêncio. ".repeat(5),
              }],
            },
            ...(index === 0 ? [
              ...(options.omitImage ? [] : [{ type: "paragraph", content: [{ type: "image", attrs: { src: imageSentinel, alt: "Ilustração local da trilha" } }] }]),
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
  };
}

const publicationDirectories = new Map<string, string>();
const pdfPaths = new Map<string, string>();
let server: Awaited<ReturnType<typeof startFidelityAssetServer>>["server"] | undefined;
let browser: Awaited<ReturnType<typeof env.chromium.launch>> | undefined;

try {
  await mkdir(artifactDirectory, { recursive: true });
  const templateDirectory = path.join(env.repoDirectory, "templates", templateId);
  const [manifestText, themeCss] = await Promise.all([
    readFile(path.join(templateDirectory, "template.json"), "utf8"),
    readFile(path.join(templateDirectory, "theme.css"), "utf8"),
  ]);
  const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);

  async function buildVariant(key: string, options: { extraWord?: boolean; omitImage?: boolean; marginTopDeltaMm?: number; dropFont?: boolean }) {
    const design = resolveDesign({ manifest, themeCss, formatId });
    if (options.marginTopDeltaMm) design.marginsMm.top += options.marginTopDeltaMm;
    const pkg = await createPublicationPackage({ book: makeBook(options), design, outputRoot: outputDirectory, fontSourceDirectory: fontDirectory });
    let html = await readFile(pkg.htmlPath, "utf8");
    html = html.replace(imageSentinel, `./${fixtureImageName}`);
    await writeFile(pkg.htmlPath, html, "utf8");
    if (!options.omitImage) await writeFile(path.join(pkg.directory, fixtureImageName), createFixturePng("landscape"));
    if (options.dropFont) {
      const css = (await readFile(pkg.cssPath, "utf8"))
        .replace(/@font-face\s*\{[^}]+\}\n?/gu, "")
        .replace(/Lora,\s*/gu, "");
      await writeFile(pkg.cssPath, css, "utf8");
    }
    publicationDirectories.set(key, pkg.directory);
    return pkg;
  }

  const basePkg = await buildVariant("base", {});
  await buildVariant("margin-2mm", { marginTopDeltaMm: 2 });
  await buildVariant("line-wrap", { extraWord: true });
  await buildVariant("missing-img", { omitImage: true });
  await buildVariant("font-sub", { dropFont: true });

  const runner = createVivliostyleRunner({ cliPath: env.cliPath });
  const pdfHashes: string[] = [];
  for (const runIndex of [1, 2, 3]) {
    const pdfPath = path.join(basePkg.directory, `book-${runIndex}.pdf`);
    await runner({ inputFile: basePkg.htmlPath, outputFile: pdfPath, cwd: basePkg.directory, timeoutMs: 180_000, browserPath: env.browserPath });
    pdfPaths.set(`base-${runIndex}`, pdfPath);
    pdfHashes.push(sha256Bytes(await readFile(pdfPath)));
  }

  const started = await startFidelityAssetServer(env, (key) => publicationDirectories.get(key), (key) => pdfPaths.get(key));
  server = started.server;
  browser = await env.chromium.launch({ headless: true, executablePath: env.browserPath });

  const viewerRuns = [
    await captureViewer({ browser, origin: started.origin, publicationKey: "base", viewport }),
    await captureViewer({ browser, origin: started.origin, publicationKey: "base", viewport }),
    await captureViewer({ browser, origin: started.origin, publicationKey: "base", viewport }),
  ];
  const targetWidth = viewerRuns[0]!.pagePositions[0]!.boundsCssPx.width;
  const pdfRuns = [
    await rasterizePdfPages({ browser, origin: started.origin, publicationKey: "base-1", targetWidth, viewport }),
    await rasterizePdfPages({ browser, origin: started.origin, publicationKey: "base-2", targetWidth, viewport }),
    await rasterizePdfPages({ browser, origin: started.origin, publicationKey: "base-3", targetWidth, viewport }),
  ];

  const stripDiff = (items: Awaited<ReturnType<typeof compareVisualPages>>) => items.map((item) => ({
    pageNumber: item.pageNumber,
    dimensions: item.dimensions,
    changedPixelRatio: item.changedPixelRatio,
    significantChangedRatio: item.significantChangedRatio,
    meanAbsoluteChannelError: item.meanAbsoluteChannelError,
    foregroundIntersectionOverUnion: item.foregroundIntersectionOverUnion,
    dilatedForegroundMinRecallR1: item.dilatedForegroundMinRecallR1,
    dilatedForegroundMinRecallR2: item.dilatedForegroundMinRecallR2,
    classification: item.classification,
  }));

  const viewerRepeatability = [
    stripDiff(await compareVisualPages({ browser, origin: started.origin, leftPages: viewerRuns[0]!.pageCaptures, rightPages: viewerRuns[1]!.pageCaptures, viewport })),
    stripDiff(await compareVisualPages({ browser, origin: started.origin, leftPages: viewerRuns[0]!.pageCaptures, rightPages: viewerRuns[2]!.pageCaptures, viewport })),
  ];
  const pdfRepeatability = [
    stripDiff(await compareVisualPages({ browser, origin: started.origin, leftPages: pdfRuns[0]!, rightPages: pdfRuns[1]!, viewport })),
    stripDiff(await compareVisualPages({ browser, origin: started.origin, leftPages: pdfRuns[0]!, rightPages: pdfRuns[2]!, viewport })),
  ];
  const baselineViewerVsPdf = stripDiff(await compareVisualPages({
    browser,
    origin: started.origin,
    leftPages: viewerRuns[0]!.pageCaptures,
    rightPages: pdfRuns[0]!,
    viewport,
  }));

  for (const page of [...viewerRepeatability.flat(), ...pdfRepeatability.flat()]) {
    assert.equal(page.classification.band, "antialiasing-e-rasterizacao", "execuções repetidas no mesmo renderer devem permanecer na faixa mínima de ruído");
    assert.ok(page.significantChangedRatio <= 0.0005, `ruído intra-renderer inesperado na página ${page.pageNumber}: ${JSON.stringify(page)}`);
  }
  for (const page of baselineViewerVsPdf) {
    assert.equal(page.classification.band, "antialiasing-e-rasterizacao");
  }

  const perturbations: Record<string, unknown> = {};
  for (const key of ["line-wrap", "missing-img", "margin-2mm", "font-sub"]) {
    const capture = await captureViewer({ browser, origin: started.origin, publicationKey: key, viewport });
    const cmp = stripDiff(await compareVisualPages({
      browser,
      origin: started.origin,
      leftPages: [capture.pageCaptures[2]!],
      rightPages: [pdfRuns[0]![2]!],
      viewport,
    }));
    perturbations[key] = cmp[0];
  }
  perturbations["swapped-pages-p3-vs-p5"] = stripDiff(await compareVisualPages({
    browser,
    origin: started.origin,
    leftPages: [viewerRuns[0]!.pageCaptures[2]!],
    rightPages: [pdfRuns[0]![4]!],
    viewport,
  }))[0];

  const report = {
    schemaVersion: 1,
    templateId,
    formatId,
    versions: { ...env.versions, browser: browser.version() },
    pdfHashesAcrossRuns: pdfHashes,
    viewerRepeatability,
    pdfRepeatability,
    baselineViewerVsPdf,
    perturbations,
  };
  await writeFile(path.join(artifactDirectory, "calibration-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  process.stdout.write(`CALIBRATION_REPORT=${JSON.stringify({ baselinePages: baselineViewerVsPdf.length, bands: baselineViewerVsPdf.map((p) => p.classification.band), perturbations })}\n`);
} finally {
  await browser?.close();
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  await rm(outputDirectory, { recursive: true, force: true });
}
