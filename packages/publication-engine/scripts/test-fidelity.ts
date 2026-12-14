import assert from "node:assert/strict";
import { classifyVisualMetrics, compareFidelity, normalizeFidelityText, type FidelityObservation } from "../src/fidelity";

const observation = (renderer: FidelityObservation["renderer"], widthMm: number): FidelityObservation => ({
  publicationId: "publication-1", revisionIdentity: "revision-1", packageDigest: "sha256:package-1",
  templateId: "classic-novel", formatId: "A4", renderer,
  renderConfig: { spread: false, allPages: true }, versions: { engine: "0.1.0", renderer: "2.47.0" },
  pages: [{ widthMm, heightMm: 297, text: "Capítulo 1\nTexto editorial." }],
  loadedFonts: ["Lora"], loadedImages: [],
});

const withinTolerance = compareFidelity(observation("viewer", 210), observation("pdf", 210.49));
assert.equal(withinTolerance.verdict, "pass", "diferença dimensional inferior a 0,5 mm é aceita");
assert.equal(compareFidelity(observation("viewer", 210), observation("pdf", 210.51)).verdict, "fail");

const reordered = observation("pdf", 210);
reordered.pages[0]!.text = "Texto editorial. Capítulo 1";
assert.equal(compareFidelity(observation("viewer", 210), reordered).verdict, "fail", "ordem de leitura deve ser comparada");

const differentFont = observation("pdf", 210);
differentFont.loadedFonts = ["Outra fonte"];
assert.equal(compareFidelity(observation("viewer", 210), differentFont).verdict, "fail", "substituição tipográfica deve ser detectada");

const differentPageBreak = observation("pdf", 210);
differentPageBreak.pages.push({ widthMm: 210, heightMm: 297, text: "continuação" });
assert.equal(compareFidelity(observation("viewer", 210), differentPageBreak).verdict, "fail", "quebra/quantidade de páginas divergente deve ser detectada");

const differentIdentity = { ...observation("pdf", 210), packageDigest: "sha256:other" };
assert.equal(compareFidelity(observation("viewer", 210), differentIdentity).checks[0]?.verdict, "fail", "publicações com bytes diferentes nunca podem passar como o mesmo par");

assert.equal(normalizeFidelityText("Sumário\n1. Capítulo 1 ......... 3"), normalizeFidelityText("Sumário Capítulo 1 ................................................................ 3"),
  "numeração de lista e líderes tipográficos do sumário são apresentação, preservando título e fólio");
assert.equal(normalizeFidelityText("A porta rangeu.1. Registro de prova de nota de rodapé."), normalizeFidelityText("A porta rangeu.1 Registro de prova de nota de rodapé."),
  "o marcador numérico automático da nota não altera o texto editorial comparado");
assert.equal(
  normalizeFidelityText("O relógio parou. 1\n1. Nota histórica sobre o relógio.", { footnoteTexts: ["Nota histórica sobre o relógio."] }),
  normalizeFidelityText("O relógio parou.1\nNota histórica sobre o relógio.", { footnoteTexts: ["Nota histórica sobre o relógio."] }),
  "notas parametrizadas removem o marcador CSS gerado sem apagar números do manuscrito",
);
assert.equal(
  normalizeFidelityText("O ano era 1920. Capítulo 1"),
  "O ano era 1920. Capítulo 1",
  "números do próprio texto editorial nunca podem ser removidos",
);

const accentDifference = observation("pdf", 210);
accentDifference.pages[0]!.text = "Capitulo 1\nTexto editorial.";
assert.equal(compareFidelity(observation("viewer", 210), accentDifference).verdict, "fail", "diferenças de acentuação devem continuar visíveis");

const matchingFoliosViewer: FidelityObservation = {
  ...observation("viewer", 210),
  tocEntries: [{ title: "CAPÍTULO 1 — O CASARÃO", page: 4 }],
  chapterFolios: [{ title: "CAPÍTULO 1 — O CASARÃO", physicalPage: 4, printedPage: 4 }],
};
const matchingFoliosPdf: FidelityObservation = {
  ...observation("pdf", 210),
  tocEntries: [{ title: "Capítulo 1 — O casarão", page: 4 }],
  chapterFolios: [{ title: "Capítulo 1 — O casarão", physicalPage: 4, printedPage: 4 }],
};
assert.equal(compareFidelity(matchingFoliosViewer, matchingFoliosPdf).verdict, "pass", "sumário e fólios equivalentes devem passar");

const mismatchedFoliosPdf: FidelityObservation = {
  ...matchingFoliosPdf,
  chapterFolios: [{ title: "Capítulo 1 — O casarão", physicalPage: 5, printedPage: 5 }],
};
assert.equal(compareFidelity(matchingFoliosViewer, mismatchedFoliosPdf).verdict, "fail", "divergência de fólio entre Viewer e PDF deve falhar");

assert.equal(
  classifyVisualMetrics({
    changedPixelRatio: 0.02, significantChangedRatio: 0.0004, meanAbsoluteChannelError: 0.14,
    foregroundIntersectionOverUnion: 0.95, dilatedForegroundMinRecallR1: 1, dilatedForegroundMinRecallR2: 1,
  }).band,
  "antialiasing-e-rasterizacao",
);
assert.equal(
  classifyVisualMetrics({
    changedPixelRatio: 0.023, significantChangedRatio: 0.0049, meanAbsoluteChannelError: 0.64,
    foregroundIntersectionOverUnion: 0.91, dilatedForegroundMinRecallR1: 0.97, dilatedForegroundMinRecallR2: 0.972,
  }).band,
  "alerta-composicao-ou-quebra",
);
assert.equal(
  classifyVisualMetrics({
    changedPixelRatio: 0.10, significantChangedRatio: 0.07, meanAbsoluteChannelError: 8.7,
    foregroundIntersectionOverUnion: 0.32, dilatedForegroundMinRecallR1: 0.55, dilatedForegroundMinRecallR2: 0.59,
  }).band,
  "divergencia-estrutural",
);

process.stdout.write("✓ comparador de fidelidade: tolerância física, conteúdo, sumário/fólios, classificação visual e identidade do par\n");
