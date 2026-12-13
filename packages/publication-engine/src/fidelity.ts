export type FidelityPage = {
  widthMm: number;
  heightMm: number;
  text: string;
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

export function compareFidelity(viewer: FidelityObservation, pdf: FidelityObservation): FidelityComparison {
  if (viewer.renderer !== "viewer" || pdf.renderer !== "pdf") throw new Error("As observações precisam identificar Viewer e PDF corretamente.");
  const checks: FidelityComparison["checks"] = [];
  const add = (name: string, severity: "critical" | "major", passed: boolean, detail: string) => checks.push({ name, severity, verdict: passed ? "pass" : "fail", detail });
  const samePublication = viewer.publicationId === pdf.publicationId
    && viewer.revisionIdentity === pdf.revisionIdentity
    && viewer.packageDigest === pdf.packageDigest
    && viewer.templateId === pdf.templateId
    && viewer.formatId === pdf.formatId
    && JSON.stringify(sortRecord(viewer.renderConfig)) === JSON.stringify(sortRecord(pdf.renderConfig));
  add("identidade imutável do pacote", "critical", samePublication,
    `publicação=${viewer.publicationId === pdf.publicationId}; revisão=${viewer.revisionIdentity === pdf.revisionIdentity}; digest=${viewer.packageDigest === pdf.packageDigest}; template/formato=${viewer.templateId === pdf.templateId && viewer.formatId === pdf.formatId}; configuração=${JSON.stringify(sortRecord(viewer.renderConfig)) === JSON.stringify(sortRecord(pdf.renderConfig))}`);
  add("quantidade de páginas", "critical", viewer.pages.length === pdf.pages.length, `Viewer=${viewer.pages.length}; PDF=${pdf.pages.length}`);
  const dimensionsMatch = viewer.pages.length === pdf.pages.length && viewer.pages.every((page, index) => {
    const other = pdf.pages[index];
    return other !== undefined && Math.abs(page.widthMm - other.widthMm) <= DIMENSION_TOLERANCE_MM
      && Math.abs(page.heightMm - other.heightMm) <= DIMENSION_TOLERANCE_MM;
  });
  add("geometria física", "major", dimensionsMatch, `tolerância=${DIMENSION_TOLERANCE_MM} mm; páginas comparadas=${Math.min(viewer.pages.length, pdf.pages.length)}`);
  const viewerText = viewer.pages.map(({ text }) => normalizeFidelityText(text));
  const pdfText = pdf.pages.map(({ text }) => normalizeFidelityText(text));
  const mismatchedTextPages = viewerText.flatMap((text, index) => text === pdfText[index] ? [] : [index + 1]);
  const sameText = viewerText.length === pdfText.length && mismatchedTextPages.length === 0;
  add("conteúdo por página e ordem", "critical", sameText,
    `páginas com texto: Viewer=${viewerText.filter(Boolean).length}; PDF=${pdfText.filter(Boolean).length}; divergências nas páginas=${mismatchedTextPages.join(", ") || "nenhuma"}`);
  const viewerFonts = [...new Set(viewer.loadedFonts)].sort();
  const pdfFonts = [...new Set(pdf.loadedFonts)].sort();
  add("fontes carregadas", "major", viewerFonts.length > 0 && JSON.stringify(viewerFonts) === JSON.stringify(pdfFonts),
    `fontes: Viewer=${viewerFonts.join(", ") || "nenhuma"}; PDF=${pdfFonts.join(", ") || "nenhuma"}`);
  const viewerImages = [...new Set(viewer.loadedImages)].sort();
  const pdfImages = [...new Set(pdf.loadedImages)].sort();
  add("imagens carregadas", "major", JSON.stringify(viewerImages) === JSON.stringify(pdfImages),
    `recursos de imagem identificados: Viewer=${viewerImages.join(", ") || "nenhum"}; PDF=${pdfImages.join(", ") || "nenhum"}`);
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

export function normalizeFidelityText(value: string): string {
  return value.normalize("NFC")
    .replace(/(?:\.\s*){6,}/gu, " ")
    .replace(/(?:^|\s)\d+\.\s*(?=Capítulo\s+\d+\b)/gu, " ")
    .replace(/\d+\.?\s*(?=Registro de prova de nota de rodap)/gu, " ")
    .replace(/(?<=[.!?])\s+(?=\d+\b)/gu, "")
    .replace(/[\s\u00a0]+/gu, " ")
    .trim();
}

function sortRecord(record: Record<string, string | number | boolean>): Record<string, string | number | boolean> {
  return Object.fromEntries(Object.entries(record).sort(([left], [right]) => left.localeCompare(right)));
}
