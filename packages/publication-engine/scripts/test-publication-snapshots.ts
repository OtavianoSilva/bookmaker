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
  "classic-novel": { html: "dc316c731b43d27688a338fd81290b01a27415c5370da1de17bc974f6f575d9c", css: "874c6877730ef1bb9d257d8b0c52f0391c122bb87a5ad62944a198536f408faa" },
  "modern-novel": { html: "dc316c731b43d27688a338fd81290b01a27415c5370da1de17bc974f6f575d9c", css: "c19a6cfc8743c3654d74a23f950ad71059c85a21fa6df7f2bb3605b33315da80" },
  "classic-horror": { html: "dc316c731b43d27688a338fd81290b01a27415c5370da1de17bc974f6f575d9c", css: "9228dcc624de36ae99e211254c0b1fb6bd3b2863f065a55a0d1ef2ae72b51819" },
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
