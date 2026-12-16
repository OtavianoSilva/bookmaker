"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BOOK_FORMATS, type BookDesignSelection } from "@bookmaker/book-schema";
import { generatePublicationCss, resolveDesign, type ResolvedDesign } from "@bookmaker/publication-engine";
import type { TemplateAsset } from "@/server/templates/catalog";

type Props = {
  bookId: string;
  initialDesign: BookDesignSelection;
  initialResolvedDesign: ResolvedDesign;
  designNeedsRepair: boolean;
  templates: TemplateAsset[];
  previewSectionHtml: string;
};

export function PublicationDesigner({ bookId, initialDesign, initialResolvedDesign, designNeedsRepair, templates, previewSectionHtml }: Props) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState<string>(initialDesign.templateId);
  const [formatId, setFormatId] = useState<string>(initialDesign.formatId);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const template = templates.find(({ manifest }) => manifest.id === templateId);
  const format = BOOK_FORMATS.find((item) => item.id === formatId);
  const resolvedDesign = useMemo(() => {
    if (!template || !format) return null;
    if (templateId === initialResolvedDesign.templateId && formatId === initialResolvedDesign.formatId) return initialResolvedDesign;
    return resolveDesign({ ...template, formatId });
  }, [format, formatId, initialResolvedDesign, template, templateId]);
  const preview = useMemo(() => {
    if (!template || !format || !resolvedDesign) return { success: false as const, error: "Escolha um template e um formato disponíveis." };
    const css = generatePublicationCss(resolvedDesign);
    if (!css.success) return css;
    const scale = Math.min(1, 400 / (format.widthMm * 96 / 25.4));
    const cssPerScreenOnly = `@media screen { body { margin: 0; padding: 16px 0; background: #eeece5; } .preview-page { margin: 0 auto; transform: scale(${scale}); transform-origin: top center; box-shadow: 0 3px 18px #0002; } }`;
    const fontBase = typeof window === "undefined" ? "/templates/" : `${window.location.origin}/templates/`;
    const srcDoc = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${fontBase}"><style>${css.css}\n${cssPerScreenOnly}</style></head><body data-format-id="${format.id}" data-width-mm="${format.widthMm}" data-height-mm="${format.heightMm}"><main class="book-publication preview-page">${previewSectionHtml}</main></body></html>`;
    return { success: true as const, srcDoc, scale };
  }, [format, previewSectionHtml, resolvedDesign, template]);

  async function saveDesign() {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/books/${bookId}/design`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, formatId }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const responseError = result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : "Não foi possível salvar as configurações.";
        setError(responseError);
      } else {
        setMessage("Configurações salvas.");
        router.refresh();
      }
    } catch (cause: unknown) {
      setError(cause instanceof Error ? "Não foi possível conectar ao servidor. Tente salvar novamente." : "Não foi possível salvar as configurações.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="publication-designer" aria-labelledby="publication-design-title">
    <div className="publication-designer-heading">
      <div><p className="eyebrow">DIAGRAMAÇÃO</p><h2 id="publication-design-title">Template e formato</h2></div>
      <span className="muted">A prévia mostra uma página do manuscrito.</span>
    </div>
    {designNeedsRepair && <p className="form-message save-error" role="alert" data-testid="design-corrupt-warning">O design salvo está corrompido. A prévia usa configurações do catálogo sem substituir o que está salvo. Clique em “Salvar diagramação” para gravar explicitamente o design exibido.</p>}
    <div className="publication-designer-layout">
      <div className="publication-controls">
        <label htmlFor="template-selection">Template editorial</label>
        <select id="template-selection" aria-label="Template editorial" value={templateId} onChange={(event) => { setTemplateId(event.currentTarget.value); setMessage(""); setError(""); }}>
          {templates.map(({ manifest }) => <option key={manifest.id} value={manifest.id}>{manifest.name}</option>)}
        </select>
        {template && <div className="template-summary"><strong>{template.manifest.name}</strong><p>{template.manifest.description}</p><span>{template.manifest.typography.family} · {template.manifest.typography.sizePt} pt · entrelinha {template.manifest.typography.lineHeight}</span><p>Formatos compatíveis: {template.manifest.supportedFormats.map((id) => BOOK_FORMATS.find((item) => item.id === id)?.label ?? id).join(", ")}</p></div>}

        <label htmlFor="format-selection">Formato físico</label>
        <select id="format-selection" aria-label="Formato físico" value={formatId} onChange={(event) => { setFormatId(event.currentTarget.value); setMessage(""); setError(""); }}>
          {BOOK_FORMATS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <p className="muted">As margens padrão acompanham o template e são aplicadas à folha de impressão.</p>
        <button className="primary-button" type="button" disabled={saving || !preview.success} onClick={() => void saveDesign()}>{saving ? "Salvando…" : "Salvar diagramação"}</button>
        {message && <p className="form-message" role="status">{message}</p>}
        {error && <p className="form-message save-error" role="alert">{error}</p>}
      </div>
      <div className="publication-preview-panel">
        <div className="publication-preview-heading"><strong>Prévia de página</strong>{format && <span>{format.label} · {format.widthMm} × {format.heightMm} mm</span>}</div>
        {format && <div className="publication-preview" data-testid="publication-preview" data-template-id={template?.manifest.id} data-format-id={format.id} data-width-mm={format.widthMm} data-height-mm={format.heightMm}>
          {preview.success ? <iframe title={`Prévia ${template?.manifest.name} em ${format.label}`} sandbox="" srcDoc={preview.srcDoc} style={{ height: `${Math.round(format.heightMm * 96 / 25.4 * preview.scale + 32)}px` }} /> : <p role="alert">{preview.error}</p>}
        </div>}
        <p className="preview-limitation">Prévia de um trecho em página única. Não simula paginação, quebras finais, cabeçalhos ou rodapés do Vivliostyle; notas de rodapé aparecem junto ao texto e no PDF serão movidas para o pé da página.</p>
      </div>
    </div>
  </section>;
}
