import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const POINT_TOLERANCE = 1;

export type PdfChapterExpectation = {
  title: string;
  marker: string;
};

export type PdfValidationInput = {
  widthMm: number;
  heightMm: number;
  expectedFontFamily: string;
  chapters: PdfChapterExpectation[];
};

export type PdfValidationReport = {
  pageCount: number;
  widthPt: number;
  heightPt: number;
  widthMm: number;
  heightMm: number;
  embeddedFontCount: number;
  fontFamily: string;
  chapterPages: Array<{ title: string; physicalPage: number; printedPage: number; tocPage: number }>;
};

type PdfTextItem = {
  str: string;
  transform: number[];
  fontName: string;
};

type ParsedFont = {
  missingFile?: boolean;
  systemFontInfo?: unknown;
};

export function normalizePdfText(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/[\s\u00a0]+/gu, " ").trim();
}

export async function validatePdfBuffer(bytes: Uint8Array, expected: PdfValidationInput): Promise<PdfValidationReport> {
  assert.ok(bytes.byteLength > 1_000, "PDF vazio ou truncado (menos de 1001 bytes)");
  assert.equal(Buffer.from(bytes.subarray(0, 5)).toString("ascii"), "%PDF-", "assinatura PDF inválida");
  assert.ok(expected.chapters.length >= 2, "a validação do sumário exige ao menos dois capítulos");

  const rawPdf = Buffer.from(bytes).toString("latin1");
  assert.doesNotMatch(rawPdf, /\/CropBox\b/u, "PDF inesperadamente define CropBox; não é possível tratar o recorte visível como MediaBox");
  const pdfBaseFonts = [...rawPdf.matchAll(/\/BaseFont\s*\/([^\s/<>()]+)/g)].map((match) => match[1]!);
  const familyNeedle = normalizeFontName(expected.expectedFontFamily);
  assert.ok(pdfBaseFonts.some((name) => normalizeFontName(name).includes(familyNeedle)),
    `família ${expected.expectedFontFamily} ausente dos recursos de fonte do PDF: ${pdfBaseFonts.join(", ")}`);
  assert.ok(!pdfBaseFonts.some((name) => /^(?:arial|helvetica|times|palatino|georgia|courier|symbol|zapfdingbats)$/i.test(stripSubsetPrefix(name))),
    `o PDF contém substituição por fonte genérica: ${pdfBaseFonts.join(", ")}`);

  const loadingTask = getDocument({ data: new Uint8Array(bytes) });
  try {
    const document = await loadingTask.promise;
    assert.ok(document.numPages > 0, "PDF deve conter ao menos uma página");

    const pageTexts: string[] = [];
    const pageItems: PdfTextItem[][] = [];
    const fonts = new Map<string, ParsedFont>();
    const pageDimensions: Array<{ widthPt: number; heightPt: number }> = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const [x0, y0, x1, y1] = page.view;
      const widthPt = (x1! - x0!) * page.userUnit;
      const heightPt = (y1! - y0!) * page.userUnit;
      assert.ok(widthPt > 0 && heightPt > 0, `página física ${pageNumber} tem MediaBox inválido`);
      assert.ok(Math.abs(widthPt - expected.widthMm * 72 / 25.4) <= POINT_TOLERANCE,
        `página ${pageNumber}: largura MediaBox ${widthPt.toFixed(2)} pt, esperada ${mmToPoints(expected.widthMm).toFixed(2)} pt`);
      assert.ok(Math.abs(heightPt - expected.heightMm * 72 / 25.4) <= POINT_TOLERANCE,
        `página ${pageNumber}: altura MediaBox ${heightPt.toFixed(2)} pt, esperada ${mmToPoints(expected.heightMm).toFixed(2)} pt`);
      pageDimensions.push({ widthPt, heightPt });

      const textContent = await page.getTextContent();
      // A lista de operadores resolve os objetos FontFaceObject do parser PDF.js.
      await page.getOperatorList();
      const items = textContent.items.flatMap((item) => "str" in item && "fontName" in item
        ? [{ str: item.str, transform: [...item.transform], fontName: item.fontName }]
        : []);
      for (const item of items) {
        if (!fonts.has(item.fontName)) fonts.set(item.fontName, page.commonObjs.get(item.fontName) as ParsedFont);
      }
      pageItems.push(items);
      pageTexts.push(items.map(({ str }) => str).join(" "));
    }

    assert.ok(fonts.size > 0, "PDF não possui fontes de texto para verificar");
    for (const [name, font] of fonts) {
      assert.equal(font.missingFile, false, `fonte ${name} não tem programa incorporado no PDF`);
      assert.ok(font.systemFontInfo == null, `fonte ${name} depende de substituição do sistema`);
    }

    const normalizedPages = pageTexts.map(normalizePdfText);
    const normalizedChapters = expected.chapters.map(({ title, marker }) => ({
      title: normalizePdfText(title), marker: normalizePdfText(marker),
    }));
    const tocPageIndex = normalizedPages.findIndex((text) => text.includes("sumario")
      && normalizedChapters.every(({ title }) => text.includes(title)));
    assert.ok(tocPageIndex >= 0, "sumário completo não foi extraído de uma página do PDF");

    const chapterPages: PdfValidationReport["chapterPages"] = [];
    let previousChapterPage = tocPageIndex;
    for (let index = 0; index < expected.chapters.length; index++) {
      const chapter = expected.chapters[index]!;
      const normalized = normalizedChapters[index]!;
      const physicalPageIndex = normalizedPages.findIndex((text, pageIndex) => pageIndex > tocPageIndex
        && text.includes(normalized.title) && text.includes(normalized.marker));
      assert.ok(physicalPageIndex > tocPageIndex, `${chapter.title}: título ou frase identificadora ausente após o sumário; páginas do título=${normalizedPages.map((text, i) => text.includes(normalized.title) ? i + 1 : 0).filter(Boolean)}; páginas do marcador=${normalizedPages.map((text, i) => text.includes(normalized.marker) ? i + 1 : 0).filter(Boolean)}`);
      assert.ok(physicalPageIndex > previousChapterPage, `${chapter.title}: ordem dos capítulos foi alterada ou capítulos foram compostos na mesma página`);
      previousChapterPage = physicalPageIndex;

      const tocText = normalizedPages[tocPageIndex]!;
      const titleOffset = tocText.indexOf(normalized.title);
      const nextTitle = normalizedChapters[index + 1]?.title;
      const nextTitleOffset = nextTitle ? tocText.indexOf(nextTitle, titleOffset + normalized.title.length) : -1;
      assert.ok(titleOffset >= 0, `${chapter.title}: entrada ausente do sumário`);
      const entryText = tocText.slice(titleOffset, nextTitleOffset >= 0 ? nextTitleOffset : undefined);
      const leaderPageMatch = entryText.match(/\.{3,}\s*(\d+)/u);
      const tocPage = leaderPageMatch ? Number(leaderPageMatch[1]) : undefined;
      assert.ok(tocPage && tocPage > 0, `${chapter.title}: número de página ausente no sumário (entrada: ${entryText})`);

      const physicalPageItems = pageItems[physicalPageIndex]!;
      const centerX = pageDimensions[physicalPageIndex]!.widthPt / 2;
      const printedCandidates = physicalPageItems.filter(({ str, transform }) => /^\d+$/u.test(str.trim())
        && transform[5]! < 45 && Math.abs(transform[4]! - centerX) < 50);
      const printedPageText = printedCandidates.sort((left, right) => right.transform[5]! - left.transform[5]!)[0]?.str.trim();
      const printedPage = printedPageText ? Number(printedPageText) : NaN;
      assert.ok(Number.isSafeInteger(printedPage) && printedPage > 0,
        `${chapter.title}: número impresso não encontrado no rodapé da página física ${physicalPageIndex + 1}`);
      assert.equal(tocPage, printedPage,
        `${chapter.title}: sumário aponta página ${tocPage}, mas o fólio impresso na página física ${physicalPageIndex + 1} é ${printedPage}; entrada extraída=${entryText}`);
      chapterPages.push({ title: chapter.title, physicalPage: physicalPageIndex + 1, printedPage, tocPage });
    }

    const completeText = normalizePdfText(pageTexts.join(" "));
    const expectedText = expected.chapters.flatMap(({ title, marker }) => [title, marker]);
    for (const phrase of expectedText) assert.ok(completeText.includes(normalizePdfText(phrase)), `texto esperado ausente: ${phrase}`);

    const firstDimension = pageDimensions[0]!;
    assert.ok(pageDimensions.every(({ widthPt, heightPt }) => Math.abs(widthPt - firstDimension.widthPt) <= POINT_TOLERANCE
      && Math.abs(heightPt - firstDimension.heightPt) <= POINT_TOLERANCE), "as páginas do mesmo PDF têm MediaBox divergentes");
    return {
      pageCount: document.numPages,
      widthPt: firstDimension.widthPt,
      heightPt: firstDimension.heightPt,
      widthMm: pointsToMm(firstDimension.widthPt),
      heightMm: pointsToMm(firstDimension.heightPt),
      embeddedFontCount: fonts.size,
      fontFamily: expected.expectedFontFamily,
      chapterPages,
    };
  } finally {
    await loadingTask.destroy();
  }
}

function normalizeFontName(value: string): string {
  return stripSubsetPrefix(value).replace(/[^a-z0-9]/giu, "").toLocaleLowerCase("en-US");
}

function stripSubsetPrefix(value: string): string {
  return value.replace(/^[A-Z]{6}\+/u, "");
}

function mmToPoints(value: number): number {
  return value * 72 / 25.4;
}

function pointsToMm(value: number): number {
  return value * 25.4 / 72;
}
