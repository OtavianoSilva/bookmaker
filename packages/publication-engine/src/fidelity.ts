export type FidelityPage = {
  widthMm: number;
  heightMm: number;
  text: string;
};

export type FidelityObservation = {
  templateId: string;
  formatId: string;
  renderer: "viewer" | "pdf";
  pages: FidelityPage[];
  loadedFonts: string[];
  loadedImages: string[];
};

export type FidelityComparison = {
  templateId: string;
  formatId: string;
  verdict: "pass" | "fail";
  checks: Array<{ name: string; verdict: "pass" | "fail"; detail: string }>;
};

const DIMENSION_TOLERANCE_MM = 0.5;

export function compareFidelity(viewer: FidelityObservation, pdf: FidelityObservation): FidelityComparison {
  if (viewer.renderer !== "viewer" || pdf.renderer !== "pdf") throw new Error("As observações precisam identificar Viewer e PDF corretamente.");
  if (viewer.templateId !== pdf.templateId || viewer.formatId !== pdf.formatId) throw new Error("As observações precisam pertencer ao mesmo template e formato.");
  const checks: FidelityComparison["checks"] = [];
  const add = (name: string, passed: boolean, detail: string) => checks.push({ name, verdict: passed ? "pass" : "fail", detail });
  add("quantidade de páginas", viewer.pages.length === pdf.pages.length, `Viewer=${viewer.pages.length}; PDF=${pdf.pages.length}`);
  const dimensionsMatch = viewer.pages.length === pdf.pages.length && viewer.pages.every((page, index) => {
    const other = pdf.pages[index];
    return other !== undefined && Math.abs(page.widthMm - other.widthMm) <= DIMENSION_TOLERANCE_MM
      && Math.abs(page.heightMm - other.heightMm) <= DIMENSION_TOLERANCE_MM;
  });
  add("geometria física", dimensionsMatch, `tolerância=${DIMENSION_TOLERANCE_MM} mm; páginas comparadas=${Math.min(viewer.pages.length, pdf.pages.length)}`);
  const viewerText = viewer.pages.map(({ text }) => normalizeText(text));
  const pdfText = pdf.pages.map(({ text }) => normalizeText(text));
  add("conteúdo por página e ordem", JSON.stringify(viewerText) === JSON.stringify(pdfText),
    `páginas com texto: Viewer=${viewerText.filter(Boolean).length}; PDF=${pdfText.filter(Boolean).length}`);
  const viewerFonts = [...new Set(viewer.loadedFonts)].sort();
  const pdfFonts = [...new Set(pdf.loadedFonts)].sort();
  add("fontes carregadas", viewerFonts.length > 0 && JSON.stringify(viewerFonts) === JSON.stringify(pdfFonts),
    `fontes: Viewer=${viewerFonts.join(", ") || "nenhuma"}; PDF=${pdfFonts.join(", ") || "nenhuma"}`);
  const viewerImages = [...new Set(viewer.loadedImages)].sort();
  const pdfImages = [...new Set(pdf.loadedImages)].sort();
  add("imagens carregadas", JSON.stringify(viewerImages) === JSON.stringify(pdfImages),
    `recursos de imagem identificados: Viewer=${viewerImages.join(", ") || "nenhum"}; PDF=${pdfImages.join(", ") || "nenhum"}`);
  return { templateId: viewer.templateId, formatId: viewer.formatId, verdict: checks.every(({ verdict }) => verdict === "pass") ? "pass" : "fail", checks };
}

function normalizeText(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/[\s\u00a0]+/gu, " ").trim();
}
