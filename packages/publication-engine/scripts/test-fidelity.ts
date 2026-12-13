import assert from "node:assert/strict";
import { compareFidelity, type FidelityObservation } from "../src/fidelity";

const observation = (renderer: FidelityObservation["renderer"], widthMm: number): FidelityObservation => ({
  templateId: "classic-novel", formatId: "A4", renderer,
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
assert.throws(() => compareFidelity(observation("viewer", 210), { ...observation("pdf", 210), formatId: "A5" }), /mesmo template e formato/);
process.stdout.write("✓ comparador de fidelidade: tolerância física, conteúdo e identidade do par\n");
