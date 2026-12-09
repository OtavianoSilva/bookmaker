import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTemplateManifest } from "@bookmaker/book-schema";
import { compileBookToHtml, generatePublicationCss, resolveDesign } from "../src/index";

const packageDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDirectory = path.resolve(packageDirectory, "../../templates/classic-novel");
const manifest = parseTemplateManifest(JSON.parse(await readFile(path.join(templateDirectory, "template.json"), "utf8")) as unknown);
const themeCss = await readFile(path.join(templateDirectory, "theme.css"), "utf8");
const template = { manifest, themeCss, formatId: "A5" };
const design = resolveDesign(template, { formatId: "A4", marginsMm: { top: 25, right: 25, bottom: 25, left: 25 }, typography: { sizePt: 12 } }, { formatId: "14x21cm", marginsMm: { left: 20 }, typography: { lineHeight: 1.8 } });
assert.equal(design.schemaVersion, 1);
assert.equal(design.templateId, "classic-novel");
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
assert.match(html, /Livro &lt;script&gt;injetado&lt;\/script&gt;/);
assert.match(html, /<section id="title-page" class="title-page"/);
assert.match(html, /Autora &#39;Teste&#39;/);
assert.match(html, /<nav id="table-of-contents" class="table-of-contents"/);
assert.match(html, /href="#chapter-1">Capítulo &amp; Um<\/a>/);
assert.match(html, /<section class="book-section chapter" id="chapter-1"/);
assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
assert.match(html, /<a href="https:\/\/example\.test\/path\?a=1&amp;b=2" rel="noopener noreferrer"><u><code><s><em><strong>/);
assert.doesNotMatch(html, /Comentário editorial privado/);
assert.match(html, /role="doc-endnotes"/);
assert.match(html, /Nota de rodapé incluída\./);
assert.match(html, /<ol start="3">/);
assert.match(html, /<br>/);
assert.match(html, /<hr>/);
assert.match(html, /class="scene-break"/);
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
}

process.stdout.write("✓ compilador seguro, seções geradas e resolução de design em camadas\n");
