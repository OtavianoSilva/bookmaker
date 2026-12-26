import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  BOOK_FORMATS,
  BOOK_TEMPLATE_IDS,
  TemplateManifestSchema,
  buildPrintCss,
  parseTemplateManifest,
} from "@bookmaker/book-schema";
import { loadTemplateCatalog } from "../src/server/templates/catalog";
import { preservedResolvedDesignOptions, readResolvedBookDesign } from "../src/server/books/resolved-design";
import { upgradeResolvedDesignV2, parseResolvedDesignCompatible } from "@bookmaker/publication-engine";
import { compileBookToHtml, generatePublicationCss, renderPublicationSection, resolveDesign } from "@bookmaker/publication-engine";

const manifest = {
  id: "classic-novel",
  name: "Romance clássico",
  description: "Composição tradicional para ficção.",
  supportedFormats: ["A4", "A5", "14x21cm", "16x23cm"],
  typography: { family: "Georgia, serif", sizePt: 11, lineHeight: 1.55, alignment: "justify" },
  defaultMarginsMm: {
    A4: { top: 22, right: 20, bottom: 22, left: 25 },
    A5: { top: 20, right: 16, bottom: 20, left: 20 },
    "14x21cm": { top: 19, right: 15, bottom: 19, left: 19 },
    "16x23cm": { top: 20, right: 16, bottom: 20, left: 20 },
  },
};

const referenceCssHashes: Record<(typeof BOOK_TEMPLATE_IDS)[number], string> = {
  "classic-novel": "4281b94ace5391998e43578771db178f914c78816226d2d52996b0ce1a3b3108",
  "modern-novel": "b65796c1cc9e00cbcba0f9c191beb2b8cca589ecd6815d57320258626a4070fd",
  "classic-horror": "a327c1ee193d72300b4d30f14563f5575ffd11b237abe451608111d7cfc3b3a6",
};

assert.equal(TemplateManifestSchema.safeParse(manifest).success, true);
assert.equal(TemplateManifestSchema.safeParse({ ...manifest, typography: { ...manifest.typography, family: "serif;body{display:none}" } }).success, false);
assert.throws(() => parseTemplateManifest({ ...manifest, id: "bad-template" }), /manifesto.*inválido/i);
assert.deepEqual(BOOK_FORMATS.map(({ id, widthMm, heightMm }) => [id, widthMm, heightMm]), [
  ["A4", 210, 297],
  ["A5", 148, 210],
  ["14x21cm", 140, 210],
  ["16x23cm", 160, 230],
]);
assert.deepEqual(BOOK_TEMPLATE_IDS, ["classic-novel", "modern-novel", "classic-horror"]);

const generated = buildPrintCss({ templateId: "classic-novel", formatId: "A5", marginsMm: manifest.defaultMarginsMm.A5 }, manifest, ".book-publication p { text-align: justify; }");
assert.equal(generated.success, true);
if (generated.success) {
  assert.match(generated.css, /size:\s*148mm\s+210mm/);
  assert.match(generated.css, /margin:\s*20mm\s+16mm\s+20mm\s+20mm/);
  assert.match(generated.css, /text-align:\s*justify/);
}

assert.equal(buildPrintCss({ templateId: "unknown", formatId: "A5", marginsMm: manifest.defaultMarginsMm.A5 }, manifest, "").success, false);
assert.equal(buildPrintCss({ templateId: "classic-novel;body{color:red}", formatId: "A5", marginsMm: manifest.defaultMarginsMm.A5 }, manifest, "").success, false);
assert.equal(buildPrintCss({ templateId: "classic-novel", formatId: "A5", marginsMm: { ...manifest.defaultMarginsMm.A5, left: 3 } }, manifest, "").success, false);
assert.equal(buildPrintCss({ templateId: "classic-novel", formatId: "A5", marginsMm: { ...manifest.defaultMarginsMm.A5, left: "3mm;body{color:red}" } }, manifest, "").success, false);
assert.equal(buildPrintCss({ templateId: "classic-novel", formatId: "A5;body{color:red}", marginsMm: manifest.defaultMarginsMm.A5 }, manifest, "").success, false);
const safePreview = renderPublicationSection({ id: "preview-chapter", type: "CHAPTER", title: "Prévia", position: 0, content: { type: "doc", content: [
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Capítulo" }] },
  { type: "paragraph", content: [{ type: "text", text: "— Olá <script>" }] },
  { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Citação" }] }] },
  { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Item" }] }] }] },
  { type: "sceneBreak" },
  { type: "image", attrs: { src: "https://example.test/capa.png", alt: "Capa" } },
  { type: "footnote", attrs: { text: "Nota" } },
  { type: "paragraph", content: [{ type: "text", text: "perigoso", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
] } }, "tolerant");
assert.match(safePreview, /class="book-section chapter"/);
assert.match(safePreview, /<h2>Capítulo<\/h2>/);
assert.match(safePreview, /class="dialogue"/);
assert.match(safePreview, /&lt;script&gt;/);
assert.doesNotMatch(safePreview, /<script>/);
assert.match(safePreview, /<blockquote>/);
assert.match(safePreview, /<ul>/);
assert.match(safePreview, /class="scene-break"/);
assert.match(safePreview, /<img src="https:\/\/example\.test\/capa\.png"/);
assert.match(safePreview, /class="footnote"/);
assert.doesNotMatch(safePreview, /href="javascript:/);
assert.doesNotMatch(safePreview, /nota editorial privada|editorial-note/i);

async function testCatalog() {
  const catalog = await loadTemplateCatalog();
  const staleV1 = await readResolvedBookDesign({ templateId: "classic-novel", formatId: "A5" }, {
    schemaVersion: 1,
    resolvedDesign: { schemaVersion: 1, templateId: "classic-novel", formatId: "A5", themeCss: ".book-preview { color: red; }" },
  });
  assert.equal(staleV1.schemaVersion, 3);
  assert.ok(staleV1.themeCss.includes(".book-publication"));
  assert.doesNotMatch(staleV1.themeCss, /\.book-preview/);
  const v2 = { ...staleV1, schemaVersion: 2 };
  const upgraded = upgradeResolvedDesignV2(v2);
  assert.equal(upgraded.schemaVersion, 3);
  assert.equal(upgraded.themeCss, staleV1.themeCss);
  assert.deepEqual(upgraded.manifest, staleV1.manifest);
  assert.deepEqual(upgraded.typography, staleV1.typography);
  assert.deepEqual(upgraded.marginsMm, staleV1.marginsMm);
  assert.equal(parseResolvedDesignCompatible(v2).schemaVersion, 3);
  const customV2Css = `${staleV1.themeCss}\n.book-publication[data-v2-custom-css=\"preserved\"] { --v2-custom-marker: preserved; }`;
  const customV2 = await readResolvedBookDesign(
    { templateId: "classic-novel", formatId: "A5" },
    { schemaVersion: 2, resolvedDesign: { ...v2, themeCss: customV2Css } },
  );
  assert.equal(customV2.themeCss, customV2Css, "livro salvo em v2 deve preservar themeCss fora do catálogo");
  const customV2PublicationCss = generatePublicationCss(customV2);
  assert.equal(customV2PublicationCss.success, true);
  if (customV2PublicationCss.success) {
    assert.match(customV2PublicationCss.css, /--v2-custom-marker:\s*preserved/, "exportação deve incluir themeCss preservado do v2");
  }
  assert.throws(() => upgradeResolvedDesignV2({ ...v2, themeCss: "" }), /v2 está corrompido/i);
  assert.throws(() => parseResolvedDesignCompatible({ ...staleV1, schemaVersion: 3, widthMm: 999 }), /v3 está corrompido/i);
  const preserved = preservedResolvedDesignOptions({
    schemaVersion: 3,
    resolvedDesign: staleV1,
    overrides: { book: { typography: { sizePt: 12 } }, section: { "chapter-1": { marginsMm: { left: 18 } } } },
  }, staleV1);
  assert.deepEqual(preserved.overrides, {
    book: { typography: { sizePt: 12 } },
    section: { "chapter-1": { marginsMm: { left: 18 } } },
  });
  const templateSwapOptions = preservedResolvedDesignOptions({
    schemaVersion: 3, resolvedDesign: staleV1,
    overrides: { book: { hyphenation: { enabled: true }, marginsMm: { left: 19 }, typography: { sizePt: 12 } }, section: { "chapter-1": { marginsMm: { left: 18 } } } },
  }, staleV1, { typography: { family: "Lora" }, marginsMm: { left: 19 } });
  assert.deepEqual(templateSwapOptions.overrides, {
    book: { hyphenation: { enabled: true }, marginsMm: { left: 19 }, typography: { family: "Lora" } },
    section: { "chapter-1": { marginsMm: { left: 18 } } },
  }, "atualizar design do livro deve preservar outras camadas de override reservadas");
  const resetBookTypography = preservedResolvedDesignOptions(templateSwapOptions, staleV1, {});
  assert.deepEqual(resetBookTypography.overrides, {
    book: { hyphenation: { enabled: true } },
    section: { "chapter-1": { marginsMm: { left: 18 } } },
  }, "restaurar design do livro não deve descartar camadas reservadas no livro ou seção");
  assert.equal(catalog.length, 3);
  assert.deepEqual(catalog.map(({ manifest: item }) => item.id), BOOK_TEMPLATE_IDS);
  for (const { themeCss } of catalog) {
    for (const selector of [".book-publication p", ".book-publication h1", "blockquote", "ul", "ol", ".dialogue", ".scene-break", "img", ".footnote"]) {
      assert.ok(themeCss.includes(selector), `CSS deve tratar ${selector}`);
    }
    assert.doesNotMatch(themeCss, /font-family\s*:|font-size\s*:|line-height\s*:|text-align\s*:/, "tipografia deve vir do design resolvido");
    assert.doesNotMatch(themeCss, /Georgia|Arial|Helvetica|Palatino|Courier|Times|serif|monospace/i, "temas não podem depender de fontes do sistema");
  }
  assert.equal(new Set(catalog.map(({ themeCss }) => themeCss)).size, 3, "os três templates devem ter estilos diferentes");
  for (const template of catalog) {
    const publicationCss = generatePublicationCss(resolveDesign({ ...template, formatId: "A5" }));
    assert.equal(publicationCss.success, true);
    if (publicationCss.success) {
      const hash = createHash("sha256").update(publicationCss.css).digest("hex");
      assert.equal(hash, referenceCssHashes[template.manifest.id], `${template.manifest.id}: CSS de referência do commit main 626ba73`);
    }
  }

  const parityDocument = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "— Diálogo de prova" }] }] };
  const previewHtml = renderPublicationSection({ id: "chapter-1", type: "CHAPTER", title: "Capítulo", position: 0, content: parityDocument }, "tolerant");
  const compiledHtml = compileBookToHtml({
    title: "Prova de paridade", author: "Autora", language: "pt-BR",
    sections: [{ id: "chapter", type: "CHAPTER", title: "Capítulo", position: 0, content: parityDocument }],
  });
  const repeatedCompiledHtml = compileBookToHtml({
    title: "Prova de paridade", author: "Autora", language: "pt-BR",
    sections: [{ id: "chapter", type: "CHAPTER", title: "Capítulo", position: 0, content: parityDocument }],
  });
  assert.equal(compiledHtml, repeatedCompiledHtml, "HTML sem overrides deve permanecer idêntico entre execuções");
  const regressions: string[] = [];
  for (const { manifest: item, themeCss } of catalog) {
    if (!themeCss.includes(".book-publication")) regressions.push(`${item.id}: tema não seleciona a raiz do HTML compilado`);
  }
  if (!compiledHtml.includes(previewHtml)) regressions.push("prévia e compilador geram HTML diferente para o mesmo documento");
  assert.deepEqual(regressions, [], regressions.join("; "));
  process.stdout.write("✓ manifestos, formatos físicos e geração segura de CSS\n");
}

void testCatalog().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
