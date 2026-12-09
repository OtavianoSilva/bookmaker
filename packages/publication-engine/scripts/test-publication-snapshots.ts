import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOOK_TEMPLATE_IDS, parseTemplateManifest } from "@bookmaker/book-schema";
import { compileBookToHtml, generatePublicationCss, resolveDesign } from "../src/index";

const packageDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templatesDirectory = path.resolve(packageDirectory, "../../templates");
const expectedSnapshots = {
  "classic-novel": { html: "e6c5f63ea465b1eb69db143c88b04a6f1ad69bd958355315bafb3f851e6ea6b8", css: "5d3c0656e85f2ad332e8fa024f7bfe6a3958fae85c446600fed248f7f499ece7" },
  "modern-novel": { html: "e6c5f63ea465b1eb69db143c88b04a6f1ad69bd958355315bafb3f851e6ea6b8", css: "3f2d23870476f3a99308edc9a09a83a9785caa3196a28d6609eaf06594b8caef" },
  "classic-horror": { html: "e6c5f63ea465b1eb69db143c88b04a6f1ad69bd958355315bafb3f851e6ea6b8", css: "b497772edeef419829e9a96873c1408e870e1a02b17a048d61fcc57cb4a08605" },
};
const snapshots: Record<string, { html: string; css: string }> = {};
for (const templateId of BOOK_TEMPLATE_IDS) {
  const directory = path.join(templatesDirectory, templateId);
  const [manifestText, themeCss] = await Promise.all([
    readFile(path.join(directory, "template.json"), "utf8"),
    readFile(path.join(directory, "theme.css"), "utf8"),
  ]);
  const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
  const resolved = resolveDesign({ manifest, themeCss, formatId: "A5" });
  const generatedCss = generatePublicationCss(resolved);
  assert.equal(generatedCss.success, true);
  if (!generatedCss.success) throw new Error(generatedCss.error);
  const html = compileBookToHtml({
    title: "Amostra do manuscrito",
    subtitle: "Verificação editorial",
    author: "Equipe Bookmaker",
    language: "pt-BR",
    sections: [
      { id: "front", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [] } },
      { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário", position: 1, content: { type: "doc", content: [] } },
      { id: "chapter-1", type: "CHAPTER", title: "Primeiro capítulo", position: 2, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto estável para a amostra.", marks: [{ type: "italic" }] }] }] } },
    ],
  });
  snapshots[templateId] = {
    html: createHash("sha256").update(html, "utf8").digest("hex"),
    css: createHash("sha256").update(generatedCss.css, "utf8").digest("hex"),
  };
}

assert.deepEqual(snapshots, expectedSnapshots, "HTML/CSS estáveis dos três templates mudaram; revise a alteração intencionalmente.");
process.stdout.write("✓ snapshots estáveis de HTML/CSS nos três templates\n");
