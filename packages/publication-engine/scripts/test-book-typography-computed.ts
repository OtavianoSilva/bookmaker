import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOOK_TEMPLATE_IDS, parseTemplateManifest } from "@bookmaker/book-schema";
import { applyBookDesignOverrides, compileBookToHtml, generatePublicationCss, resolveDesign } from "../src/index";
import { resolveFidelityEnvironment } from "./fidelity-harness";

const engineDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templatesDirectory = path.resolve(engineDirectory, "../../templates");
const env = await resolveFidelityEnvironment();
const browser = await env.chromium.launch({ headless: true, executablePath: env.browserPath });
const overrides = { indentEm: 2, paragraphSpacingEm: 1.25, widows: 3, orphans: 3, color: "#123456" };
const book = {
  title: "Computed styles", author: "Teste", language: "pt-BR",
  sections: [{ id: "chapter", type: "CHAPTER", title: "Capítulo de teste", position: 0, content: { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "Parágrafo de abertura longo para testar a composição." }] },
    { type: "paragraph", content: [{ type: "text", text: "Parágrafo comum suficientemente longo para medir as propriedades computadas." }] },
    { type: "paragraph", content: [{ type: "text", text: "— Diálogo de teste." }] },
    { type: "sceneBreak" },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Citação de teste." }] }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Item da lista." }] }] }] },
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Título um" }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Título dois" }] },
    { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Título três" }] },
    { type: "paragraph", content: [{ type: "text", text: "Texto com nota " }, { type: "footnote", attrs: { text: "Nota de rodapé." } }] },
  ] } }],
};

try {
  for (const templateId of BOOK_TEMPLATE_IDS) {
    const directory = path.join(templatesDirectory, templateId);
    const [manifestText, themeCss] = await Promise.all([
      readFile(path.join(directory, "template.json"), "utf8"), readFile(path.join(directory, "theme.css"), "utf8"),
    ]);
    const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
    const design = applyBookDesignOverrides(resolveDesign({ manifest, themeCss, formatId: "A5" }), { typography: overrides });
    const generated = generatePublicationCss(design);
    assert.equal(generated.success, true);
    if (!generated.success) throw new Error(generated.error);
    const page = await browser.newPage();
    await page.setContent(compileBookToHtml(book));
    await page.addStyleTag({ content: `${themeCss}\n${generated.css}` });
    const computed = await page.evaluate(() => {
      const opening = getComputedStyle(document.querySelector("p.chapter-opening-paragraph")!);
      const common = getComputedStyle(document.querySelector("p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break)")!);
      const dialogue = getComputedStyle(document.querySelector("p.dialogue")!);
      const scene = getComputedStyle(document.querySelector("p.scene-break")!);
      const quote = getComputedStyle(document.querySelector("blockquote p")!);
      const list = getComputedStyle(document.querySelector("li p")!);
      const h1 = getComputedStyle(document.querySelector("h1")!);
      const h2 = getComputedStyle(document.querySelector("h2")!);
      const h3 = getComputedStyle(document.querySelector("h3")!);
      const footnote = getComputedStyle(document.querySelector(".footnote")!);
      const dropcap = getComputedStyle(document.querySelector("p.chapter-opening-paragraph")!, "::first-letter");
      return {
        openingIndent: opening.textIndent,
        common: { indent: `${parseFloat(common.textIndent) / parseFloat(common.fontSize)}em`, spacing: `${parseFloat(common.marginBottom) / parseFloat(common.fontSize)}em`, widows: common.widows, orphans: common.orphans, color: common.color },
        dialogueIndent: `${parseFloat(dialogue.textIndent) / parseFloat(dialogue.fontSize)}em`, dialogueColor: dialogue.color,
        scene: { indent: `${parseFloat(scene.textIndent) / parseFloat(scene.fontSize)}em`, align: scene.textAlign, spacing: scene.marginBottom, color: scene.color },
        quoteColor: quote.color, listColor: list.color,
        headingColors: [h1.color, h2.color, h3.color], footnoteColor: footnote.color,
        dropcap: { float: dropcap.float, sizeRatio: parseFloat(dropcap.fontSize) / parseFloat(opening.fontSize) },
        rootColor: getComputedStyle(document.querySelector(".book-publication")!).color,
      };
    });
    process.stdout.write(`${templateId} ${JSON.stringify(computed)}\n`);
    assert.ok(Math.abs(parseFloat(computed.common.indent) - 2) < 0.01, `${templateId}: parágrafo comum indent 2em`);
    assert.ok(Math.abs(parseFloat(computed.common.spacing) - 1.25) < 0.01, `${templateId}: parágrafo comum espaçamento 1.25em`);
    assert.equal(computed.common.widows, "3", `${templateId}: widows 3`);
    assert.equal(computed.common.orphans, "3", `${templateId}: orphans 3`);
    assert.equal(computed.common.color, "rgb(18, 52, 86)", `${templateId}: cor do corpo`);
    assert.equal(parseFloat(computed.openingIndent), 0, `${templateId}: abertura sem recuo`);
    assert.equal(computed.dialogueIndent, "0em", `${templateId}: diálogo preserva recuo do tema`);
    assert.equal(computed.dialogueColor, "rgb(18, 52, 86)", `${templateId}: diálogo herda cor do corpo`);
    assert.equal(computed.scene.indent, "0em", `${templateId}: separador sem recuo`);
    assert.equal(computed.scene.align, "center", `${templateId}: separador centralizado`);
    assert.ok(parseFloat(computed.scene.spacing) > 0, `${templateId}: separador mantém margem do tema`);
    const themedSceneColors: Record<string, string> = { "classic-horror": "rgb(123, 74, 86)", "modern-novel": "rgb(83, 116, 136)" };
    assert.equal(computed.scene.color, themedSceneColors[templateId] ?? "rgb(18, 52, 86)", `${templateId}: cor intencional do separador`);
    assert.equal(computed.quoteColor, templateId === "modern-novel" ? "rgb(68, 91, 104)" : "rgb(18, 52, 86)", `${templateId}: citação mantém cor própria ou herda corpo`);
    assert.equal(computed.listColor, "rgb(18, 52, 86)", `${templateId}: lista herda cor`);
    const themedHeadingColors: Record<string, string> = { "classic-novel": "rgb(41, 35, 29)", "classic-horror": "rgb(84, 45, 56)", "modern-novel": "rgb(23, 43, 58)" };
    assert.deepEqual(computed.headingColors, Array(3).fill(themedHeadingColors[templateId]), `${templateId}: títulos preservam cores do tema`);
    const themedFootnoteColors: Record<string, string> = { "classic-novel": "rgb(101, 86, 62)", "classic-horror": "rgb(104, 65, 74)", "modern-novel": "rgb(81, 107, 121)" };
    assert.equal(computed.footnoteColor, themedFootnoteColors[templateId], `${templateId}: nota preserva cor do tema`);
    if (templateId === "classic-novel") {
      assert.equal(computed.dropcap.float, "left", "classic-novel: capitular flutua");
      assert.ok(Math.abs(computed.dropcap.sizeRatio - 2.8) < 0.01, "classic-novel: capitular permanece proporcional em 2.8em");
    }
    await page.emulateMedia({ media: "print" });
    const printStyles = await page.evaluate(() => {
      const paragraph = getComputedStyle(document.querySelector("p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break)")!);
      return {
        indent: parseFloat(paragraph.textIndent) / parseFloat(paragraph.fontSize),
        spacing: parseFloat(paragraph.marginBottom) / parseFloat(paragraph.fontSize),
        widows: paragraph.widows,
        orphans: paragraph.orphans,
        color: paragraph.color,
      };
    });
    assert.ok(Math.abs(printStyles.indent - 2) < 0.01, `${templateId}: print indent 2em`);
    assert.ok(Math.abs(printStyles.spacing - 1.25) < 0.01, `${templateId}: print spacing 1.25em`);
    assert.equal(printStyles.widows, "3", `${templateId}: print widows`);
    assert.equal(printStyles.orphans, "3", `${templateId}: print orphans`);
    assert.equal(printStyles.color, "rgb(18, 52, 86)", `${templateId}: print color`);
    process.stdout.write(`${templateId} print ${JSON.stringify(printStyles)}\n`);
    await page.close();

    const resolvedTypographyDesign = applyBookDesignOverrides(resolveDesign({ manifest, themeCss, formatId: "A5" }), {
      typography: { family: "Montserrat", sizePt: 12, lineHeight: 1.8, alignment: "left" },
    });
    const resolvedCss = generatePublicationCss(resolvedTypographyDesign);
    assert.equal(resolvedCss.success, true);
    if (!resolvedCss.success) throw new Error(resolvedCss.error);
    const resolvedPage = await browser.newPage();
    await resolvedPage.setContent(compileBookToHtml(book));
    await resolvedPage.addStyleTag({ content: `${themeCss}\n${resolvedCss.css}` });
    const resolvedStyles = await resolvedPage.evaluate(() => {
      const root = getComputedStyle(document.querySelector(".book-publication")!);
      return { family: root.fontFamily, size: root.fontSize, lineHeight: parseFloat(root.lineHeight) / parseFloat(root.fontSize), alignment: root.textAlign };
    });
    assert.match(resolvedStyles.family, /Montserrat/);
    assert.equal(resolvedStyles.size, "16px");
    assert.ok(Math.abs(resolvedStyles.lineHeight - 1.8) < 0.01);
    assert.equal(resolvedStyles.alignment, "left");
    await resolvedPage.close();
  }
} finally {
  await browser.close();
}
