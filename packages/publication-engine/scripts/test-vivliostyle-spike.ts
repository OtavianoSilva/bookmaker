import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { BOOK_TEMPLATE_IDS, parseTemplateManifest } from "@bookmaker/book-schema";
import { generatePublicationCss, listPublicationFontAssets, resolveDesign } from "../src/index";
import { createPublicationPackage } from "../src/publication-package";
import { createVivliostyleRunner, VIVLIOSTYLE_VERSION } from "../src/vivliostyle-runner";

const packageDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootDirectory = path.resolve(packageDirectory, "../..");
const cliDirectory = path.join(rootDirectory, "node_modules", "@vivliostyle", "cli");
const cliMetadata = JSON.parse(await readFile(path.join(cliDirectory, "package.json"), "utf8")) as { version?: string; bin?: string | Record<string, string>; dependencies?: Record<string, string> };
assert.equal(cliMetadata.version, VIVLIOSTYLE_VERSION, "a CLI deve corresponder à versão fixada pelo runner");
assert.equal(VIVLIOSTYLE_VERSION, "11.6.0");
const viewerVersion = cliMetadata.dependencies?.["@vivliostyle/viewer"];
assert.ok(viewerVersion, "a CLI deve incluir o viewer Vivliostyle que implementa paginação");
const [viewerMajor, viewerMinor] = viewerVersion.split(".").map(Number);
assert.ok(viewerMajor! > 2 || (viewerMajor === 2 && viewerMinor! >= 41), `footnotes GCPM requerem Vivliostyle.js >=2.41; encontrado ${viewerVersion}`);
const cliRelativePath = typeof cliMetadata.bin === "string" ? cliMetadata.bin : cliMetadata.bin?.vivliostyle;
assert.ok(cliRelativePath, "o pacote deve expor o executável vivliostyle");
const cliPath = path.resolve(cliDirectory, cliRelativePath);
const templatesDirectory = path.join(rootDirectory, "templates");
const fontsDirectory = path.join(templatesDirectory, "fonts");
const outputDirectory = await mkdtemp(path.join(os.tmpdir(), "bookmaker-vivliostyle-spike-"));
const artifactsRoot = path.join(rootDirectory, "artifacts");
const runVivliostyle = createVivliostyleRunner({ cliPath });
const bodyText = "A luz atravessou as árvores e revelou o caminho antigo. A narradora guardou o mapa e seguiu em silêncio. ".repeat(10);
const footnoteText = "Nota de rodapé na mesma página da chamada: registro fictício do arquivo da estação.";
const secondFootnoteText = "Segunda nota de rodapé no segundo capítulo: também reinicia a numeração.";
const privateNoteText = "MARCADOR_EDITORIAL_PRIVADO_NAO_PUBLICAR";

function sampleBook(title: string) {
  return {
    title,
    subtitle: "Prova editorial fictícia",
    author: "Autora de teste",
    language: "pt-BR",
    sections: [
      { id: "title", type: "TITLE_PAGE", title: "Folha de rosto", position: 0, content: { type: "doc", content: [] } },
      { id: "toc", type: "TABLE_OF_CONTENTS", title: "Sumário", position: 1, content: { type: "doc", content: [] } },
      ...["COPYRIGHT", "DEDICATION", "EPIGRAPH", "EPILOGUE", "ACKNOWLEDGMENTS", "ABOUT_AUTHOR", "APPENDIX"].map((type, index) => ({
        id: `extra-${type.toLowerCase()}`, type, title: `Seção de prova ${type}`, position: index + 2,
        content: { type: "doc", content: [{ type: "paragraph", content: [
          { type: "text", text: `Texto de prova ${type}.` },
          ...(type === "EPILOGUE" ? [{ type: "footnote", attrs: { text: "Nota fora de capítulo para verificar reinício." } }] : []),
        ] }] },
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `chapter-${index + 1}`,
        type: "CHAPTER",
        title: `Capítulo ${index + 1}`,
        position: index + 9,
        content: {
          type: "doc",
          content: [
            { type: "paragraph", content: [
              { type: "text", text: index === 0 ? "LUMINAR começou a descer a trilha enquanto a neblina recuava." : "A manhã chegou à estação antes do primeiro trem." },
              ...(index === 0 ? [{ type: "text", text: " A nota acompanha esta chamada." }, { type: "footnote", attrs: { text: footnoteText } }] : []),
              ...(index === 1 ? [{ type: "text", text: " A segunda chamada acompanha esta outra fala." }, { type: "footnote", attrs: { text: secondFootnoteText } }] : []),
            ] },
            ...(index === 0 ? [
              { type: "sceneBreak" },
              { type: "paragraph", content: [{ type: "text", text: "— A porta ainda está aberta?", marks: [{ type: "editorialNote", attrs: { id: "private-note", text: privateNoteText } }] }] },
              { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "A placa dizia que o trem não voltaria." }] }] },
              { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Uma lanterna" }] }] }] },
            ] : []),
            ...Array.from({ length: 7 }, () => ({ type: "paragraph", content: [{ type: "text", text: bodyText, marks: [{ type: "bold" }, { type: "italic" }] }] })),
          ],
        },
      })),
    ],
  };
}

function normalizePdfText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

try {
  const exclusiveFontFamilies = new Map<string, string>();
  for (const templateId of BOOK_TEMPLATE_IDS) {
    const templateDirectory = path.join(templatesDirectory, templateId);
    const [manifestText, themeCss] = await Promise.all([
      readFile(path.join(templateDirectory, "template.json"), "utf8"),
      readFile(path.join(templateDirectory, "theme.css"), "utf8"),
    ]);
    const manifest = parseTemplateManifest(JSON.parse(manifestText) as unknown);
    const book = sampleBook(`A trilha da estação — ${manifest.name}`);
    for (const formatId of manifest.supportedFormats) {
      const design = resolveDesign({ manifest, themeCss, formatId });
      const generatedCss = generatePublicationCss(design);
      assert.equal(generatedCss.success, true);
      if (!generatedCss.success) throw new Error(generatedCss.error);
      const expectedFamily = manifest.typography.family.split(",", 1)[0].trim();
      assert.match(generatedCss.css, new RegExp(`@font-face \\{ font-family: '${expectedFamily}'`), `${templateId} deve declarar a fonte empacotada`);
      assert.match(generatedCss.css, /@footnote/);
      assert.match(generatedCss.css, /float:\s*footnote/);
      assert.match(generatedCss.css, /::footnote-call/);
      assert.match(generatedCss.css, /::footnote-marker/);
      assert.match(generatedCss.css, /target-counter\(attr\(href\), page\)/);
      assert.doesNotMatch(generatedCss.css, /Georgia|Arial|Helvetica|Palatino|Courier|Times|monospace/i);
      const fontAssets = listPublicationFontAssets(design);
      assert.equal(fontAssets.length, 8, "o pacote deve incluir somente a família resolvida e seus estilos/subconjuntos usados");

      const publicationPackage = await createPublicationPackage({
        book,
        design,
        outputRoot: outputDirectory,
        fontSourceDirectory: fontsDirectory,
      });
      const packagedHtml = await readFile(publicationPackage.htmlPath, "utf8");
      const packagedCss = await readFile(publicationPackage.cssPath, "utf8");
      assert.match(packagedHtml, /<main class="book-publication">/);
      assert.match(packagedHtml, /href="\.\/publication\.css"/);
      assert.match(packagedHtml, /class="scene-break"[^>]*>\* \* \*<\/p>/);
      assert.match(packagedHtml, /class="footnote" role="doc-footnote"/);
      assert.doesNotMatch(packagedHtml, new RegExp(privateNoteText));
      assert.doesNotMatch(packagedCss, /Georgia|Arial|Helvetica|Palatino|Courier|Times|monospace/i);
      const copiedFontFolders = await readdir(path.join(publicationPackage.directory, "fonts"));
      assert.deepEqual(copiedFontFolders, [path.basename(fontAssets[0]!.split("/")[0]!)]);
      const copiedFontFiles = await readdir(path.join(publicationPackage.directory, "fonts", copiedFontFolders[0]!));
      assert.equal(copiedFontFiles.length, fontAssets.length);

      const pdfPath = path.join(publicationPackage.directory, "book.pdf");
      await runVivliostyle({
        inputFile: publicationPackage.htmlPath,
        outputFile: pdfPath,
        cwd: publicationPackage.directory,
        timeoutMs: 180_000,
        browserPath: process.env.BOOKMAKER_BROWSER_PATH,
      });
      const pdf = await readFile(pdfPath);
      assert.ok(pdf.byteLength > 1_000, `${templateId}/${formatId} precisa gerar um PDF não vazio`);
      assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
      const pdfSource = pdf.toString("latin1");
      const pdfFontNames = [...pdfSource.matchAll(/\/BaseFont\s*\/([^\s/<>()]+)/g)].map((match) => match[1]!);
      const expectedPdfFamily = expectedFamily.replaceAll(" ", "").toLowerCase();
      assert.ok(pdfFontNames.some((name) => name.toLowerCase().includes(expectedPdfFamily)), `${templateId}/${formatId}: PDF deve listar ${expectedFamily}; fontes: ${pdfFontNames.join(", ")}`);
      assert.match(pdfSource, /\/FontFile[23]?\b/, `${templateId}/${formatId}: fonte precisa estar embutida`);

      const mediaBoxes = [...pdfSource.matchAll(/\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/g)];
      assert.ok(mediaBoxes.length > 0, `${templateId}/${formatId} precisa expor MediaBox`);
      const [, x0, y0, x1, y1] = mediaBoxes[0]!;
      const widthPoints = Number(x1) - Number(x0);
      const heightPoints = Number(y1) - Number(y0);
      assert.ok(Math.abs(widthPoints - design.widthMm * 72 / 25.4) < 1, `${templateId}/${formatId}: largura MediaBox ${widthPoints} pt`);
      assert.ok(Math.abs(heightPoints - design.heightMm * 72 / 25.4) < 1, `${templateId}/${formatId}: altura MediaBox ${heightPoints} pt`);

      const pdfLoadingTask = getDocument({ data: new Uint8Array(pdf) });
      const parsedPdf = await pdfLoadingTask.promise;
      assert.ok(parsedPdf.numPages > 0);
      const pageTexts: string[] = [];
      const pageItems: Array<Array<{ str: string; y: number; height: number }>> = [];
      const renderedFontFamilies = new Set<string>();
      for (let pageNumber = 1; pageNumber <= parsedPdf.numPages; pageNumber++) {
        const page = await parsedPdf.getPage(pageNumber);
        const textContent = await page.getTextContent();
        for (const item of textContent.items) {
          if ("fontName" in item) {
            const family = textContent.styles[item.fontName]?.fontFamily;
            if (family) renderedFontFamilies.add(family);
          }
        }
        const items = textContent.items.flatMap((item) => "str" in item ? [{ str: item.str, y: item.transform[5], height: Math.hypot(item.transform[2], item.transform[3]) }] : []);
        pageItems.push(items);
        pageTexts.push(items.map(({ str }) => str).join(" "));
      }
      assert.doesNotMatch(pdfFontNames.join(" "), /Arial|Helvetica|Times|Palatino|Georgia/i, `${templateId}/${formatId}: fonte de sistema detectada; famílias no PDF.js: ${[...renderedFontFamilies].join(", ")}`);
      const normalizedPageTexts = pageTexts.map(normalizePdfText);
      const completeText = normalizedPageTexts.join(" ");
      const sectionTitles = ["COPYRIGHT", "DEDICATION", "EPIGRAPH", "EPILOGUE", "ACKNOWLEDGMENTS", "ABOUT_AUTHOR", "APPENDIX"];
      const sectionPages = sectionTitles.map((type) => normalizedPageTexts.findIndex((text) => text.toLocaleLowerCase("pt-BR").includes(`seção de prova ${type.toLocaleLowerCase("pt-BR")}`)));
      assert.ok(sectionPages.every((page) => page >= 0), `${templateId}/${formatId}: todas as seções de prova devem aparecer`);
      assert.equal(new Set(sectionPages).size, sectionPages.length, `${templateId}/${formatId}: cada seção não capitular deve começar em página própria; páginas=${sectionPages.join(",")}`);
      assert.ok(/\*\s+\*\s+\*/.test(completeText), `${templateId}/${formatId}: o separador precisa aparecer visualmente no PDF; trechos: ${pageTexts.filter((text) => text.includes("*")).join(" | ")}`);
      assert.ok(!completeText.includes(privateNoteText), `${templateId}/${formatId}: nota editorial privada apareceu no PDF`);
      for (const [callText, noteText] of [["A nota acompanha esta chamada", footnoteText], ["A segunda chamada acompanha esta outra fala", secondFootnoteText]]) {
        const callPage = normalizedPageTexts.findIndex((text) => text.includes(normalizePdfText(callText)));
        const notePage = normalizedPageTexts.findIndex((text) => text.includes(normalizePdfText(noteText)));
        assert.ok(callPage >= 0, `${templateId}/${formatId}: chamada ausente: ${callText}`);
        assert.equal(notePage, callPage, `${templateId}/${formatId}: a nota deve ficar no pé da mesma página da chamada`);
        const noteTextItem = pageItems[notePage]!.find(({ str }) => str.includes(noteText.split(" ", 1)[0]!));
        const callTextItem = pageItems[callPage]!.find(({ str }) => str.includes("acompanha"));
        assert.ok(noteTextItem && callTextItem, `${templateId}/${formatId}: texto da chamada ou nota não foi extraído (${callText}); itens=${JSON.stringify(pageItems[notePage]!.filter(({ str }) => /acompanha|chamada|nota|rodapé|segunda|numeração/i.test(str)))}`);
        assert.ok(noteTextItem.y < callTextItem.y, `${templateId}/${formatId}: a nota deve aparecer abaixo da chamada, na área de pé da página`);
        const footnoteMarker = pageItems[notePage]!.find(({ str, y }) => /^1\.?$/.test(str.trim()) && Math.abs(y - noteTextItem.y) < 4);
        assert.ok(footnoteMarker, `${templateId}/${formatId}: a numeração deve reiniciar em 1 no início de cada capítulo`);
      }
      const outsideCallPage = normalizedPageTexts.findIndex((text) => text.includes("Texto de prova EPILOGUE"));
      const outsideNotePage = normalizedPageTexts.findIndex((text) => text.includes("Nota fora de capítulo"));
      assert.equal(outsideNotePage, outsideCallPage, `${templateId}/${formatId}: nota fora de capítulo deve ficar na página da chamada`);
      const outsideNoteItem = pageItems[outsideNotePage]?.find(({ str }) => str.includes("Nota fora"));
      assert.ok(pageItems[outsideNotePage]?.some(({ str, y }) => /^1\.?$/.test(str.trim()) && Math.abs(y - (outsideNoteItem?.y ?? 0)) < 4), `${templateId}/${formatId}: nota fora de capítulo deve iniciar em 1`);

      const tocPageIndex = pageTexts.findIndex((text) => /sumário/i.test(text));
      assert.ok(tocPageIndex >= 0, `${templateId}/${formatId}: sumário ausente`);
      for (let chapterNumber = 1; chapterNumber <= 4; chapterNumber++) {
        const chapterTitle = `capítulo ${chapterNumber}`;
        const tocText = pageTexts[tocPageIndex]!.toLocaleLowerCase("pt-BR");
        const chapterPageIndex = pageTexts.findIndex((text, index) => index > tocPageIndex && text.toLocaleLowerCase("pt-BR").includes(chapterTitle));
        assert.ok(chapterPageIndex > tocPageIndex, `${templateId}/${formatId}: ${chapterTitle} ausente após sumário`);
        const chapterLinkStart = tocText.indexOf(chapterTitle);
        const nextChapterLinkStart = tocText.indexOf(`capítulo ${chapterNumber + 1}`, chapterLinkStart + chapterTitle.length);
        const tocEntry = tocText.slice(chapterLinkStart, nextChapterLinkStart < 0 ? undefined : nextChapterLinkStart);
        assert.ok(tocEntry.includes(String(chapterPageIndex + 1)), `${templateId}/${formatId}: target-counter incorreto para ${chapterTitle}`);
      }
      if (templateId === "classic-novel" && formatId === "A4") {
        const firstChapterPage = pageTexts.findIndex((text) => text.includes("começou a descer") || text.includes("LUMINAR começou"));
        const firstLetter = pageItems[firstChapterPage]?.find(({ str }) => str === "L");
        const bodyLine = pageItems[firstChapterPage]?.find(({ str }) => str.includes("UMINAR começou"));
        assert.ok(firstLetter && bodyLine && firstLetter.height > bodyLine.height * 1.8, `a capitular exclusiva do Romance clássico deve aparecer maior no PDF; itens: ${JSON.stringify(pageItems[firstChapterPage]?.slice(0, 16))}`);
      }
      if (templateId === "classic-horror") assert.ok(completeText.includes("CAPÍTULO 1"), "o tema horror deve preservar caixa alta editorial no PDF");
      exclusiveFontFamilies.set(templateId, pdfFontNames.find((name) => name.toLowerCase().includes(expectedPdfFamily))!);

      if (formatId === "A5") {
        const samplePdfPath = path.join(outputDirectory, `${templateId}-A5.pdf`);
        await copyFile(pdfPath, samplePdfPath);
      }
      await pdfLoadingTask.destroy();
      process.stdout.write(`✓ Vivliostyle CLI ${cliMetadata.version}: ${templateId}/${formatId}, MediaBox ${widthPoints.toFixed(2)} × ${heightPoints.toFixed(2)} pt; pacote, fonte, nota, separador e sumário conferidos\n`);
      await rm(publicationPackage.directory, { recursive: true, force: true });
    }
  }
  assert.equal(new Set(exclusiveFontFamilies.values()).size, 3, "cada template precisa produzir uma família visual exclusiva no PDF");
  await mkdir(artifactsRoot, { recursive: true });
  const artifactsDirectory = await mkdtemp(path.join(artifactsRoot, "etapa-5b-amostras-"));
  for (const templateId of BOOK_TEMPLATE_IDS) {
    await copyFile(path.join(outputDirectory, `${templateId}-A5.pdf`), path.join(artifactsDirectory, `${templateId}-A5.pdf`));
  }
  process.stdout.write(`Vivliostyle.js ${viewerVersion}: suporte GCPM conferido (CLI ${cliMetadata.version}).\n`);
  process.stdout.write(`PDFs de amostra A5: ${path.relative(rootDirectory, artifactsDirectory)}\n`);
} finally {
  await rm(outputDirectory, { recursive: true, force: true });
}
