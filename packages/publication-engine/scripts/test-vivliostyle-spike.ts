import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOOK_TEMPLATE_IDS, parseTemplateManifest } from "@bookmaker/book-schema";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { compileBookToHtml, generatePublicationCss, resolveDesign } from "../src/index";

const execFileAsync = promisify(execFile);
const packageDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootDirectory = path.resolve(packageDirectory, "../..");
const cliDirectory = path.join(rootDirectory, "node_modules", "@vivliostyle", "cli");
const cliMetadata = JSON.parse(await readFile(path.join(cliDirectory, "package.json"), "utf8")) as { version?: string; bin?: string | Record<string, string> };
assert.equal(cliMetadata.version, "11.6.0", "o spike precisa executar a versão fixada do Vivliostyle CLI");
const cliRelativePath = typeof cliMetadata.bin === "string" ? cliMetadata.bin : cliMetadata.bin?.vivliostyle;
assert.ok(cliRelativePath, "o pacote deve expor o executável vivliostyle");
const cliPath = path.resolve(cliDirectory, cliRelativePath);
const templatesDirectory = path.join(rootDirectory, "templates");
const fontsDirectory = path.join(templatesDirectory, "fonts");
const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "bookmaker-vivliostyle-spike-"));
const bodyText = "Esta linha de prova verifica composição tipográfica, órfãs, viúvas e paginação estável no PDF gerado localmente e no CI. ".repeat(12);

try {
  await cp(fontsDirectory, path.join(outputDirectory, "fonts"), { recursive: true });
  for (const templateId of BOOK_TEMPLATE_IDS) {
    const templateDirectory = path.join(templatesDirectory, templateId);
    const [manifestText, themeCss] = await Promise.all([
      readFile(path.join(templateDirectory, "template.json"), "utf8"),
      readFile(path.join(templateDirectory, "theme.css"), "utf8"),
    ]);
    const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
    for (const formatId of manifest.supportedFormats) {
      const design = resolveDesign({ manifest, themeCss, formatId });
      const generatedCss = generatePublicationCss(design);
      assert.equal(generatedCss.success, true);
      if (!generatedCss.success) throw new Error(generatedCss.error);
      const expectedFamily = manifest.typography.family.split(",", 1)[0].trim();
      assert.match(generatedCss.css, new RegExp(`@font-face \\{ font-family: '${expectedFamily}'`), `${templateId} deve declarar a fonte empacotada`);
      assert.match(generatedCss.css, /url\(\.\/fonts\//, "fontes devem usar caminhos relativos ao pacote");
      const sections = [
        { id: "title", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [] } },
        { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário", position: 1, content: { type: "doc", content: [] } },
        ...Array.from({ length: 4 }, (_, index) => ({
          id: `chapter-${index + 1}`,
          type: "CHAPTER",
          title: `Capítulo ${index + 1}`,
          position: index + 2,
          content: { type: "doc", content: Array.from({ length: 7 }, () => ({ type: "paragraph", content: [{ type: "text", text: bodyText, marks: [{ type: "bold" }, { type: "italic" }] }] })) },
        })),
      ];
      const html = compileBookToHtml({ title: "Livro estático do spike", subtitle: "Prova de impressão", author: "Bookmaker", language: "pt-BR", sections });
      assert.doesNotMatch(html, /<script\b/i, "o HTML estático não pode conter scripts do documento");
      assert.match(generatedCss.css, /target-counter\(attr\(href\), page\)/, "o sumário deve conter numeração de páginas por target-counter");
      const documentHtml = html.replace("</head>", `<style>${generatedCss.css}</style></head>`);
      const inputPath = path.join(outputDirectory, `${templateId}-${formatId}.html`);
      const pdfPath = path.join(outputDirectory, `${templateId}-${formatId}.pdf`);
      await writeFile(inputPath, documentHtml, "utf8");
      let buildError: unknown;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await execFileAsync(process.execPath, [cliPath, "build", inputPath, "--output", pdfPath], {
            cwd: outputDirectory,
            timeout: 180_000,
            maxBuffer: 8 * 1024 * 1024,
            windowsHide: true,
          });
          buildError = undefined;
          break;
        } catch (error) {
          buildError = error;
          const output = error && typeof error === "object" && "stdout" in error ? String(error.stdout) : "";
          const transientDetachedFrame = output.includes("Attempted to use detached Frame");
          if (!transientDetachedFrame || attempt === 3) break;
          await rm(pdfPath, { force: true });
        }
      }
      if (buildError) throw buildError;
      const pdf = await readFile(pdfPath);
      assert.ok(pdf.byteLength > 1_000, `${templateId}/${formatId} precisa gerar um PDF não vazio`);
      assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-", "a saída precisa ser PDF");
      const pdfSource = pdf.toString("latin1");
      const pdfFontNames = [...pdfSource.matchAll(/\/BaseFont\s*\/([^\s/<>()]+)/g)].map((match) => match[1]);
      assert.ok(pdfFontNames.some((name) => name.toLowerCase().includes(expectedFamily.replaceAll(" ", "").toLowerCase())), `${templateId}/${formatId}: PDF precisa listar ${expectedFamily}; fontes encontradas: ${pdfFontNames.join(", ")}`);
      assert.doesNotMatch(pdfFontNames.join(" "), /Arial|Helvetica|Times|Palatino|Georgia/i, `${templateId}/${formatId}: não deve substituir por fonte de sistema`);
      assert.match(pdfSource, /\/FontFile[23]?\b/, `${templateId}/${formatId}: o PDF deve conter arquivo de fonte embutido`);
      const mediaBoxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/g)];
      assert.ok(mediaBoxes.length > 0, `${templateId}/${formatId} precisa expor MediaBox no PDF`);
      const [, x0, y0, x1, y1] = mediaBoxes[0];
      const widthPoints = Number(x1) - Number(x0);
      const heightPoints = Number(y1) - Number(y0);
      assert.ok(Math.abs(widthPoints - design.widthMm * 72 / 25.4) < 1, `${templateId}/${formatId}: MediaBox largura ${widthPoints} pt, esperado ${design.widthMm} mm`);
      assert.ok(Math.abs(heightPoints - design.heightMm * 72 / 25.4) < 1, `${templateId}/${formatId}: MediaBox altura ${heightPoints} pt, esperado ${design.heightMm} mm`);
      const pdfLoadingTask = getDocument({ data: new Uint8Array(pdf) });
      const parsedPdf = await pdfLoadingTask.promise;
      assert.ok(parsedPdf.numPages > 0, `${templateId}/${formatId} precisa conter páginas`);
      const pageTexts: string[] = [];
      for (let pageNumber = 1; pageNumber <= parsedPdf.numPages; pageNumber++) {
        const page = await parsedPdf.getPage(pageNumber);
        const textContent = await page.getTextContent();
        pageTexts.push(textContent.items.map((item) => "str" in item ? item.str : "").join(" "));
      }
      const tocPageIndex = pageTexts.findIndex((text) => text.includes("Sumário"));
      assert.ok(tocPageIndex >= 0, `${templateId}/${formatId} precisa conter o sumário no PDF`);
      for (let chapterNumber = 1; chapterNumber <= 4; chapterNumber++) {
        const chapterTitle = `Capítulo ${chapterNumber}`;
        const chapterPageIndex = pageTexts.findIndex((text, index) => index > tocPageIndex && text.includes(chapterTitle));
        assert.ok(chapterPageIndex > tocPageIndex, `${templateId}/${formatId} precisa conter ${chapterTitle} após o sumário`);
        const chapterLinkStart = pageTexts[tocPageIndex].indexOf(chapterTitle);
        const nextChapterLinkStart = pageTexts[tocPageIndex].indexOf(`Capítulo ${chapterNumber + 1}`, chapterLinkStart + chapterTitle.length);
        const tocEntry = pageTexts[tocPageIndex].slice(chapterLinkStart, nextChapterLinkStart < 0 ? undefined : nextChapterLinkStart);
        assert.ok(tocEntry.includes(String(chapterPageIndex + 1)), `${templateId}/${formatId}: target-counter deve exibir página ${chapterPageIndex + 1} para ${chapterTitle}; linha: ${tocEntry}`);
      }
      await pdfLoadingTask.destroy();
      process.stdout.write(`✓ Vivliostyle CLI ${cliMetadata.version}: ${templateId}/${formatId}, MediaBox ${widthPoints.toFixed(2)} × ${heightPoints.toFixed(2)} pt, páginas do sumário conferidas\n`);
    }
  }
} finally {
  await rm(outputDirectory, { recursive: true, force: true });
}
