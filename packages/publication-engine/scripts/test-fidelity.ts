import assert from "node:assert/strict";
import { compareFidelity, normalizeFidelityText, type FidelityObservation } from "../src/fidelity";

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
const accentDifference = observation("pdf", 210);
accentDifference.pages[0]!.text = "Capitulo 1\nTexto editorial.";
assert.equal(compareFidelity(observation("viewer", 210), accentDifference).verdict, "fail", "diferenças de acentuação devem continuar visíveis");
process.stdout.write("✓ comparador de fidelidade: tolerância física, conteúdo e identidade do par\n");
