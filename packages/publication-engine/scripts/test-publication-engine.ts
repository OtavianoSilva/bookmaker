import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTemplateManifest } from "@bookmaker/book-schema";
import { applyBookDesignOverrides, BookDesignOverridesSchema, compileBookToHtml, generatePublicationCss, listPublicationFontAssets, renderPublicationSection, resolveDesign } from "../src/index";

const packageDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDirectory = path.resolve(packageDirectory, "../../templates/classic-novel");
const engineEntry = await readFile(path.join(packageDirectory, "src/index.ts"), "utf8");
const enginePackage = JSON.parse(await readFile(path.join(packageDirectory, "package.json"), "utf8")) as { exports?: Record<string, string> };
assert.doesNotMatch(engineEntry, /from\s+["']node:/, "entrypoint do cliente não pode importar APIs Node");
assert.equal(enginePackage.exports?.["."], "./src/index.ts");
assert.equal(enginePackage.exports?.["./package"], "./src/publication-package.ts");
assert.equal(enginePackage.exports?.["./runner"], "./src/vivliostyle-runner.ts");
const manifest = parseTemplateManifest(JSON.parse(await readFile(path.join(templateDirectory, "template.json"), "utf8")) as unknown);
const themeCss = await readFile(path.join(templateDirectory, "theme.css"), "utf8");
const template = { manifest, themeCss, formatId: "A5" };
const inheritedTextDesign = resolveDesign(template);
assert.equal(inheritedTextDesign.typography.family, "Lora, serif", "família deve herdar do template");
assert.equal(inheritedTextDesign.typography.indentEm, 1.25, "recuo deve herdar do manifesto");
assert.equal(generatePublicationCss(applyBookDesignOverrides(inheritedTextDesign, {})).success && generatePublicationCss(applyBookDesignOverrides(inheritedTextDesign, {})).css,
  generatePublicationCss(inheritedTextDesign).success && generatePublicationCss(inheritedTextDesign).css,
  "sem overrides, o CSS publicado deve ser byte a byte idêntico");
const bookTextDesign = applyBookDesignOverrides(inheritedTextDesign, { typography: {
  family: "Montserrat", sizePt: 12, lineHeight: 1.8, alignment: "left", indentEm: 0,
  paragraphSpacingEm: 0, widows: 3, orphans: 1, color: "#123456",
} });
assert.equal(bookTextDesign.typography.family, "Montserrat");
assert.equal(bookTextDesign.typography.indentEm, 0, "zero explícito deve prevalecer sobre o tema");
assert.equal(bookTextDesign.typography.paragraphSpacingEm, 0, "zero explícito deve prevalecer sobre o tema");
const restoredTextDesign = applyBookDesignOverrides(bookTextDesign, {});
assert.equal(restoredTextDesign.typography.family, "Lora, serif", "objeto vazio deve restaurar o valor herdado");
assert.equal(restoredTextDesign.typography.indentEm, 1.25, "restaurar deve recuperar o valor do template");
assert.throws(() => applyBookDesignOverrides(inheritedTextDesign, { typography: { family: "Georgia" } }), /inválido/);
assert.throws(() => applyBookDesignOverrides(inheritedTextDesign, { unknown: true }), /inválido/);
const bookMarginsDesign = applyBookDesignOverrides(inheritedTextDesign, { marginsMm: { top: 28, right: 24, bottom: 26, left: 30 } });
assert.deepEqual(bookMarginsDesign.marginsMm, { top: 28, right: 24, bottom: 26, left: 30 }, "overrides de margens devem atualizar marginsMm");
const marginsCss = generatePublicationCss(bookMarginsDesign);
assert.equal(marginsCss.success, true);
if (marginsCss.success) assert.match(marginsCss.css, /@page\s*\{[^}]*margin:\s*28mm\s+24mm\s+26mm\s+30mm;/, "CSS publicado deve refletir margens personalizadas");
const partialMarginRestored = applyBookDesignOverrides(bookMarginsDesign, { marginsMm: { top: null, right: 24, bottom: 26, left: 30 } });
assert.equal(partialMarginRestored.marginsMm.top, inheritedTextDesign.marginsMm.top, "null deve restaurar margem padrão do template");
assert.equal(partialMarginRestored.marginsMm.left, 30);
assert.deepEqual(applyBookDesignOverrides(bookMarginsDesign, {}).marginsMm, inheritedTextDesign.marginsMm, "objeto vazio deve restaurar todas as margens");
assert.throws(() => applyBookDesignOverrides(inheritedTextDesign, { marginsMm: { top: 5 } }), /inválido/);
assert.throws(() => applyBookDesignOverrides(inheritedTextDesign, { marginsMm: { left: 45 } }), /inválido/);
const design = resolveDesign(template, { formatId: "A4", marginsMm: { top: 25, right: 25, bottom: 25, left: 25 }, typography: { sizePt: 12 } }, { formatId: "14x21cm", marginsMm: { left: 20 }, typography: { lineHeight: 1.8 } });
assert.equal(design.schemaVersion, 3);
assert.equal(design.formatId, "14x21cm", "ajuste da seção deve prevalecer sobre o do livro");
assert.equal(design.widthMm, 140);
assert.equal(design.marginsMm.top, 25, "ajuste do livro deve permanecer quando a seção não o sobrescreve");
assert.equal(design.marginsMm.left, 20, "margens da seção devem prevalecer sobre as do livro");
assert.equal(design.typography.sizePt, 12);
assert.equal(design.typography.lineHeight, 1.8);
assert.throws(() => resolveDesign(template, { formatId: "A3" }), /inválido/);
assert.throws(() => resolveDesign(template, { marginsMm: { left: 2 } }), /inválido/);
assert.throws(() => resolveDesign(template, { typography: { family: "Georgia; body { color: red }" } }), /inválido/);
const a5OnlyTemplate = { ...template, manifest: { ...manifest, supportedFormats: manifest.supportedFormats.filter((formatId) => formatId === "A5") } };
assert.throws(() => resolveDesign(a5OnlyTemplate, {}, { formatId: "A4" }), /não oferece suporte/);

const capPolicyHtml = renderPublicationSection({
  id: "cap-policy",
  type: "CHAPTER",
  title: "Política da capitular",
  position: 0,
  content: { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "— Diálogo sem capitular" }] },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Citação sem capitular" }] }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Lista sem capitular" }] }] }] },
    { type: "paragraph", content: [{ type: "text", text: "Narrativa com a primeira capitular" }] },
    { type: "paragraph", content: [{ type: "footnote", attrs: { text: "Nota escapada <script>alert(1)</script>" } }] },
  ] },
});
assert.equal((capPolicyHtml.match(/class="chapter-opening-paragraph"/g) ?? []).length, 1);
assert.match(capPolicyHtml, /class="dialogue">— Diálogo sem capitular/);
assert.match(capPolicyHtml, /<blockquote><p>Citação sem capitular<\/p><\/blockquote>/);
assert.match(capPolicyHtml, /<ul><li><p>Lista sem capitular<\/p><\/li><\/ul>/);
assert.match(capPolicyHtml, /Nota escapada &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.doesNotMatch(capPolicyHtml, /<script>/);

const document = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: `Texto <script>alert("x")</script> & "seguro"`, marks: [
      { type: "bold" }, { type: "italic" }, { type: "strike" }, { type: "code" }, { type: "underline" },
      { type: "link", attrs: { href: "https://example.test/path?a=1&b=2" } },
      { type: "editorialNote", attrs: { id: "note-1", text: "Comentário editorial privado" } },
    ] }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Subtítulo semântico" }] },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Citação" }] }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Item" }] }] }] },
    { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Item numerado" }] }] }] },
    { type: "codeBlock", content: [{ type: "text", text: "const seguro = true;" }] },
    { type: "paragraph", content: [{ type: "text", text: "Antes" }, { type: "hardBreak" }, { type: "text", text: "depois" }, { type: "footnote", attrs: { text: "Nota de rodapé incluída." } }] },
    { type: "horizontalRule" },
    { type: "sceneBreak" },
    { type: "image", attrs: { src: "https://images.example.test/capa.png", alt: "Capa & imagem" } },
  ],
};
const html = compileBookToHtml({
  title: "Livro <script>injetado</script>", subtitle: "Subtítulo & detalhe", author: "Autora 'Teste'", language: "pt-BR",
  sections: [
    { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário editável", position: 1, content: { type: "doc", content: [] } },
    { id: "chapter-b", type: "CHAPTER", title: "Capítulo & Um", position: 2, content: document },
    { id: "front", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [{ type: "text", text: "Ignorado" }] } },
  ],
});
const symbolBook = { title: "Símbolos", author: "Teste", language: "pt-BR", sections: [{ id: "chapter", type: "CHAPTER", title: "Capítulo", position: 0, content: { type: "doc", content: [{ type: "sceneBreak" }] } }] };
assert.match(compileBookToHtml(symbolBook, "asterisks-3"), />\* \* \*<\/p>/);
assert.match(compileBookToHtml(symbolBook, "asterisk"), />\*<\/p>/);
assert.match(compileBookToHtml(symbolBook, "em-dash"), />—<\/p>/);
assert.match(compileBookToHtml(symbolBook, "rule"), /<hr class="scene-break"/);
assert.equal(BookDesignOverridesSchema.safeParse({ elements: { sceneBreak: { symbol: "unknown" } } }).success, false);
assert.equal(BookDesignOverridesSchema.safeParse({ elements: { dropCap: { enabled: "yes" } } }).success, false);
assert.equal(BookDesignOverridesSchema.safeParse({ elements: { footnote: { color: "red" } } }).success, false);
assert.match(html, /Livro &lt;script&gt;injetado&lt;\/script&gt;/);
assert.match(html, /<section id="title-page" class="title-page"/);
assert.match(html, /Autora &#39;Teste&#39;/);
assert.match(html, /<nav id="table-of-contents" class="table-of-contents"/);
assert.match(html, /href="#chapter-1">Capítulo &amp; Um<\/a>/);
assert.match(html, /<section class="book-section chapter" id="chapter-1"/);
assert.match(html, /class="chapter-opening-paragraph"/);
assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
assert.match(html, /<a href="https:\/\/example\.test\/path\?a=1&amp;b=2" rel="noopener noreferrer"><u><code><s><em><strong>/);
assert.doesNotMatch(html, /Comentário editorial privado/);
assert.doesNotMatch(html, /doc-endnotes|footnotes/);
assert.match(html, /<span class="footnote" role="doc-footnote">Nota de rodapé incluída\.<\/span>/);
assert.match(html, /<ol start="3">/);
assert.match(html, /<br>/);
assert.match(html, /<hr>/);
assert.match(html, /class="scene-break"/);
assert.match(html, /class="scene-break"[^>]*>\* \* \*<\/p>/);
assert.match(html, /<img src="https:\/\/images\.example\.test\/capa\.png" alt="Capa &amp; imagem" referrerpolicy="no-referrer">/);
assert.doesNotMatch(html, /<script\b/i);
const legacyHtml = compileBookToHtml({
  title: "Livro legado",
  author: "Autora",
  language: "pt-BR",
  sections: [{
    id: "legacy-chapter",
    type: "CHAPTER",
    title: "Capítulo legado",
    position: 0,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Documento antigo válido", marks: [{ type: "bold" }] }] }] },
  }],
});
assert.match(legacyHtml, /Documento antigo válido/);
assert.match(legacyHtml, /<strong>Documento antigo válido<\/strong>/);
assert.throws(() => compileBookToHtml({ title: "Livro", author: "Autora", language: "pt-BR", sections: [{ id: "chapter", type: "CHAPTER", title: "Legado inválido", position: 0, content: { type: "doc", content: [{ type: "alien" }] } }] }), /Documento inválido/);
assert.throws(() => compileBookToHtml({ title: "Livro", author: "Autora", language: "pt-BR", sections: [{ id: "chapter", type: "CHAPTER", title: "Imagem insegura", position: 0, content: { type: "doc", content: [{ type: "image", attrs: { src: "http://example.test/image.png" } }] } }] }), /Documento inválido/);
assert.throws(() => compileBookToHtml({ title: "Livro", author: "Autora", language: "pt-BR", sections: [{ id: "chapter", type: "CHAPTER", title: "Link inseguro", position: 0, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] } }] }), /Documento inválido/);

const css = generatePublicationCss(design);
assert.equal(css.success, true);
if (css.success) {
  assert.match(css.css, /@page \{ size: 140mm 210mm;/);
  assert.match(css.css, /--book-font-size: 12pt/);
  assert.match(css.css, /target-counter\(attr\(href\), page\)/);
  assert.match(css.css, /widows: 2; orphans: 2/);
  assert.match(css.css, /@page chapter/);
  assert.match(css.css, /float: footnote/);
  assert.match(css.css, /::footnote-call/);
  assert.match(css.css, /::footnote-marker/);
  assert.match(css.css, /@media screen[\s\S]*\[nota:/);
}
const textOverrideCss = generatePublicationCss(bookTextDesign);
assert.equal(textOverrideCss.success, true);
if (textOverrideCss.success) {
  assert.match(textOverrideCss.css, /\.book-publication \{ color: #123456; \}/);
  assert.match(textOverrideCss.css, /\.book-publication p:not\(\.chapter-opening-paragraph\):not\(\.dialogue\):not\(\.scene-break\) \{ text-indent: 0em; \}/);
  assert.match(textOverrideCss.css, /\.book-publication p:not\(\.scene-break\) \{ margin-bottom: 0em; \}/);
  assert.match(textOverrideCss.css, /\.book-publication p \{ widows: 3; orphans: 1; \}/);
  assert.doesNotMatch(textOverrideCss.css, /!important|html body\.book-publication/);
}
assert.ok(listPublicationFontAssets(bookTextDesign).every((asset) => asset.startsWith("montserrat/")), "PDF deve empacotar a família selecionada");

process.stdout.write("✓ compilador seguro, seções geradas e resolução de design em camadas\n");
