export type FidelityPage = {
  widthMm: number;
  heightMm: number;
  text: string;
};

export type FidelityTocEntry = {
  title: string;
  page: number;
};

export type FidelityChapterFolio = {
  title: string;
  physicalPage: number;
  printedPage: number;
};

export type FidelityObservation = {
  publicationId: string;
  revisionIdentity: string;
  packageDigest: string;
  templateId: string;
  formatId: string;
  renderer: "viewer" | "pdf";
  renderConfig: Record<string, string | number | boolean>;
  versions: Record<string, string>;
  pages: FidelityPage[];
  loadedFonts: string[];
  loadedImages: string[];
  tocEntries?: FidelityTocEntry[];
  chapterFolios?: FidelityChapterFolio[];
};

export type FidelityNormalizationOptions = {
  footnoteTexts?: string[];
  tocTitles?: string[];
};

export type VisualPageMetrics = {
  changedPixelRatio: number;
  significantChangedRatio: number;
  meanAbsoluteChannelError: number;
  foregroundIntersectionOverUnion: number;
  dilatedForegroundMinRecallR1: number;
  dilatedForegroundMinRecallR2: number;
};

export type VisualDiagnosticBand =
  | "antialiasing-e-rasterizacao"
  | "alerta-composicao-ou-quebra"
  | "divergencia-estrutural";

export type VisualDiagnosticClassification = {
  band: VisualDiagnosticBand;
  mode: "diagnostic";
  reason: string;
};

export type FidelityComparison = {
  publicationId: string;
  revisionIdentity: string;
  packageDigest: string;
  templateId: string;
  formatId: string;
  verdict: "pass" | "fail";
  checks: Array<{ name: string; severity: "critical" | "major"; verdict: "pass" | "fail"; detail: string }>;
};

const DIMENSION_TOLERANCE_MM = 0.5;

export function compareFidelity(
  viewer: FidelityObservation,
  pdf: FidelityObservation,
  normalizationOptions?: FidelityNormalizationOptions,
): FidelityComparison {
  if (viewer.renderer !== "viewer" || pdf.renderer !== "pdf") {
    throw new Error("As observações precisam identificar Viewer e PDF corretamente.");
  }
  const checks: FidelityComparison["checks"] = [];
  const add = (name: string, severity: "critical" | "major", passed: boolean, detail: string) =>
    checks.push({ name, severity, verdict: passed ? "pass" : "fail", detail });

  const samePublication = viewer.publicationId === pdf.publicationId
    && viewer.revisionIdentity === pdf.revisionIdentity
    && viewer.packageDigest === pdf.packageDigest
    && viewer.templateId === pdf.templateId
    && viewer.formatId === pdf.formatId
    && JSON.stringify(sortRecord(viewer.renderConfig)) === JSON.stringify(sortRecord(pdf.renderConfig));
  add(
    "identidade imutável do pacote",
    "critical",
    samePublication,
    `publicação=${viewer.publicationId === pdf.publicationId}; revisão=${viewer.revisionIdentity === pdf.revisionIdentity}; digest=${viewer.packageDigest === pdf.packageDigest}; template/formato=${viewer.templateId === pdf.templateId && viewer.formatId === pdf.formatId}; configuração=${JSON.stringify(sortRecord(viewer.renderConfig)) === JSON.stringify(sortRecord(pdf.renderConfig))}`,
  );

  add(
    "quantidade de páginas",
    "critical",
    viewer.pages.length === pdf.pages.length,
    `Viewer=${viewer.pages.length}; PDF=${pdf.pages.length}`,
  );

  const dimensionsMatch = viewer.pages.length === pdf.pages.length && viewer.pages.every((page, index) => {
    const other = pdf.pages[index];
    return other !== undefined
      && Math.abs(page.widthMm - other.widthMm) <= DIMENSION_TOLERANCE_MM
      && Math.abs(page.heightMm - other.heightMm) <= DIMENSION_TOLERANCE_MM;
  });
  add(
    "geometria física",
    "major",
    dimensionsMatch,
    `tolerância=${DIMENSION_TOLERANCE_MM} mm; páginas comparadas=${Math.min(viewer.pages.length, pdf.pages.length)}`,
  );

  const viewerText = viewer.pages.map(({ text }) => normalizeFidelityText(text, normalizationOptions));
  const pdfText = pdf.pages.map(({ text }) => normalizeFidelityText(text, normalizationOptions));
  const mismatchedTextPages = viewerText.flatMap((text, index) => (text === pdfText[index] ? [] : [index + 1]));
  const sameText = viewerText.length === pdfText.length && mismatchedTextPages.length === 0;
  add(
    "conteúdo por página e ordem",
    "critical",
    sameText,
    `páginas com texto: Viewer=${viewerText.filter(Boolean).length}; PDF=${pdfText.filter(Boolean).length}; divergências nas páginas=${mismatchedTextPages.join(", ") || "nenhuma"}`,
  );

  const viewerFonts = [...new Set(viewer.loadedFonts)].sort();
  const pdfFonts = [...new Set(pdf.loadedFonts)].sort();
  add(
    "fontes carregadas",
    "major",
    viewerFonts.length > 0 && JSON.stringify(viewerFonts) === JSON.stringify(pdfFonts),
    `fontes: Viewer=${viewerFonts.join(", ") || "nenhuma"}; PDF=${pdfFonts.join(", ") || "nenhuma"}`,
  );

  const viewerImages = [...new Set(viewer.loadedImages)].sort();
  const pdfImages = [...new Set(pdf.loadedImages)].sort();
  add(
    "imagens carregadas",
    "major",
    JSON.stringify(viewerImages) === JSON.stringify(pdfImages),
    `recursos de imagem identificados: Viewer=${viewerImages.join(", ") || "nenhum"}; PDF=${pdfImages.join(", ") || "nenhum"}`,
  );

  if (viewer.tocEntries !== undefined || pdf.tocEntries !== undefined || viewer.chapterFolios !== undefined || pdf.chapterFolios !== undefined) {
    const viewerToc = (viewer.tocEntries ?? []).map((entry) => ({
      title: normalizeStructuralLabel(entry.title),
      page: entry.page,
    }));
    const pdfToc = (pdf.tocEntries ?? []).map((entry) => ({
      title: normalizeStructuralLabel(entry.title),
      page: entry.page,
    }));
    const viewerFolios = (viewer.chapterFolios ?? []).map((folio) => ({
      title: normalizeStructuralLabel(folio.title),
      physicalPage: folio.physicalPage,
      printedPage: folio.printedPage,
    }));
    const pdfFolios = (pdf.chapterFolios ?? []).map((folio) => ({
      title: normalizeStructuralLabel(folio.title),
      physicalPage: folio.physicalPage,
      printedPage: folio.printedPage,
    }));
    const tocMatches = viewerToc.length > 0 && JSON.stringify(viewerToc) === JSON.stringify(pdfToc);
    const foliosMatch = viewerFolios.length > 0 && JSON.stringify(viewerFolios) === JSON.stringify(pdfFolios);
    const tocMatchesFolios = tocMatches && foliosMatch && viewerToc.every((entry, index) => {
      const folio = viewerFolios[index];
      return folio !== undefined && entry.title === folio.title && entry.page === folio.printedPage;
    });
    add(
      "sumário e fólios",
      "critical",
      tocMatches && foliosMatch && tocMatchesFolios,
      `entradas TOC: Viewer=${viewerToc.length}, PDF=${pdfToc.length}, iguais=${tocMatches}; fólios: Viewer=${viewerFolios.length}, PDF=${pdfFolios.length}, iguais=${foliosMatch}, coerentes=${tocMatchesFolios}`,
    );
  }

  return {
    publicationId: viewer.publicationId,
    revisionIdentity: viewer.revisionIdentity,
    packageDigest: viewer.packageDigest,
    templateId: viewer.templateId,
    formatId: viewer.formatId,
    verdict: checks.every(({ verdict }) => verdict === "pass") ? "pass" : "fail",
    checks,
  };
}

export function normalizeFidelityText(value: string, options?: FidelityNormalizationOptions): string {
  let normalized = value.normalize("NFC");

  for (const title of options?.tocTitles ?? []) {
    const trimmed = title.trim();
    if (!trimmed) continue;
    const escaped = escapeRegExp(trimmed).replace(/\s+/gu, "\\s+");
    normalized = normalized.replace(new RegExp(`(?:^|\\s)\\d+\\.\\s*(?=${escaped}\\s*(?:\\.\\s*){3,})`, "giu"), " ");
  }

  normalized = normalized
    .replace(/(?:^|\s)\d+\.\s*(?=Capítulo\s+\d+[^\n]*?(?:\.\s*){3,})/gu, " ")
    .replace(/(?:\.\s*){6,}/gu, " ")
    .replace(/\d+\.?\s*(?=Registro de prova de nota de rodap)/gu, " ");

  for (const noteText of options?.footnoteTexts ?? []) {
    const trimmed = noteText.trim();
    if (!trimmed) continue;
    const escaped = escapeRegExp(trimmed).replace(/\s+/gu, "\\s+");
    normalized = normalized.replace(new RegExp(`(?:^|\\s)\\d+\\.\\s*(?=${escaped})`, "gu"), " ");
  }

  return normalized
    .replace(/(?<=[.!?])\s+(?=\d+\b)/gu, "")
    .replace(/[\s\u00a0]+/gu, " ")
    .trim();
}

export function classifyVisualMetrics(metrics: VisualPageMetrics): VisualDiagnosticClassification {
  if (
    metrics.dilatedForegroundMinRecallR2 >= 0.995
    && metrics.significantChangedRatio <= 0.001
    && metrics.meanAbsoluteChannelError <= 0.25
  ) {
    return {
      band: "antialiasing-e-rasterizacao",
      mode: "diagnostic",
      reason: "Variação compatível com antialiasing subpixel e rasterização entre Blink DOM e PDF.js (recall dilatado r=2 >= 0,995, pixels com delta>32 <= 0,1% e MAE <= 0,25).",
    };
  }
  if (metrics.dilatedForegroundMinRecallR2 >= 0.90 && metrics.significantChangedRatio < 0.02) {
    return {
      band: "alerta-composicao-ou-quebra",
      mode: "diagnostic",
      reason: "Diferença moderada sugestiva de alteração de quebra de linha ou pequeno deslocamento de elementos (acima da faixa de antialiasing calibrada).",
    };
  }
  return {
    band: "divergencia-estrutural",
    mode: "diagnostic",
    reason: "Diferença visual acentuada compatível com deslocamento de margem, imagem ausente, substituição de fonte ou erro de paginação.",
  };
}

function normalizeStructuralLabel(value: string): string {
  return value.normalize("NFC").replace(/[\s\u00a0]+/gu, " ").trim().toLocaleLowerCase("pt-BR");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function sortRecord(record: Record<string, string | number | boolean>): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(record).sort(([left], [right]) => left.localeCompare(right)));
}
