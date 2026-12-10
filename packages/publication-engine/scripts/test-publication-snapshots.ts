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
  "classic-novel": { html: "dc316c731b43d27688a338fd81290b01a27415c5370da1de17bc974f6f575d9c", css: "4281b94ace5391998e43578771db178f914c78816226d2d52996b0ce1a3b3108" },
  "modern-novel": { html: "dc316c731b43d27688a338fd81290b01a27415c5370da1de17bc974f6f575d9c", css: "b65796c1cc9e00cbcba0f9c191beb2b8cca589ecd6815d57320258626a4070fd" },
  "classic-horror": { html: "dc316c731b43d27688a338fd81290b01a27415c5370da1de17bc974f6f575d9c", css: "a327c1ee193d72300b4d30f14563f5575ffd11b237abe451608111d7cfc3b3a6" },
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
