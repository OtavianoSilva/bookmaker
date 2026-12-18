"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BOOK_FORMATS, type BookDesignSelection } from "@bookmaker/book-schema";
import { applyBookDesignOverrides, BUNDLED_FONT_FAMILIES, generatePublicationCss, resolveDesign, type BookDesignOverrides } from "@bookmaker/publication-engine";
import type { TemplateAsset } from "@/server/templates/catalog";

type Props = {
  bookId: string;
  initialDesign: BookDesignSelection;
  initialOverrides: BookDesignOverrides;
  designNeedsRepair: boolean;
  templates: TemplateAsset[];
  previewSectionHtml: string;
};

export function PublicationDesigner({ bookId, initialDesign, initialOverrides, designNeedsRepair, templates, previewSectionHtml }: Props) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState<string>(initialDesign.templateId);
  const [formatId, setFormatId] = useState<string>(initialDesign.formatId);
  const [overrides, setOverrides] = useState<BookDesignOverrides>(initialOverrides);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const template = templates.find(({ manifest }) => manifest.id === templateId);
  const format = BOOK_FORMATS.find((item) => item.id === formatId);
  const inheritedDesign = useMemo(() => {
    if (!template || !format) return null;
    return resolveDesign({ ...template, formatId });
  }, [format, formatId, template]);
  const resolvedDesign = useMemo(() => inheritedDesign ? applyBookDesignOverrides(inheritedDesign, overrides) : null, [inheritedDesign, overrides]);
  const preview = useMemo(() => {
    if (!template || !format || !resolvedDesign) return { success: false as const, error: "Escolha um template e um formato disponíveis." };
    const css = generatePublicationCss(resolvedDesign);
    if (!css.success) return css;
    const scale = Math.min(1, 400 / (format.widthMm * 96 / 25.4));
    const cssPerScreenOnly = `@media screen { body { margin: 0; padding: 16px 0; background: #eeece5; } .preview-page { margin: 0 auto; transform: scale(${scale}); transform-origin: top center; box-shadow: 0 3px 18px #0002; } }`;
    const srcDoc = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="/templates/"><style>${css.css}\n${cssPerScreenOnly}</style></head><body data-format-id="${format.id}" data-width-mm="${format.widthMm}" data-height-mm="${format.heightMm}"><main class="book-publication preview-page">${previewSectionHtml}</main></body></html>`;
    return { success: true as const, srcDoc, scale };
  }, [format, previewSectionHtml, resolvedDesign, template]);

  function setTypographyOverride(key: keyof NonNullable<BookDesignOverrides["typography"]>, value: string | number) {
    setOverrides((current) => ({ ...current, typography: { ...(current.typography ?? {}), [key]: value } }));
    setMessage("");
    setError("");
  }

  function restoreTypographyOverride(key: keyof NonNullable<BookDesignOverrides["typography"]>) {
    setOverrides((current) => {
      const typography = { ...(current.typography ?? {}) };
      delete typography[key];
      return Object.keys(typography).length ? { ...current, typography } : {};
    });
  }

  async function saveDesign() {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/books/${bookId}/design`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId, formatId, overrides }),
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
      <div><p className="eyebrow">DIAGRAMAÇÃO</p><h2 id="publication-design-title">Texto do livro</h2></div>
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
        {inheritedDesign && resolvedDesign && <fieldset className="design-text-controls" data-testid="book-text-design-controls">
          <legend>Corpo do texto</legend>
          <DesignOptionRow id="family" label="Família tipográfica" inherited={inheritedDesign.typography.family} overridden={overrides.typography?.family !== undefined} onRestore={() => restoreTypographyOverride("family")}>
            <select aria-label="Família tipográfica" data-testid="design-family" value={resolvedDesign.typography.family.split(",", 1)[0]?.trim()} onChange={(event) => setTypographyOverride("family", event.currentTarget.value)}>
              {BUNDLED_FONT_FAMILIES.map((familyName) => <option key={familyName} value={familyName}>{familyName}</option>)}
            </select>
          </DesignOptionRow>
          <DesignOptionRow id="size" label="Tamanho" inherited={`${inheritedDesign.typography.sizePt} pt`} overridden={overrides.typography?.sizePt !== undefined} onRestore={() => restoreTypographyOverride("sizePt")}>
            <input aria-label="Tamanho do corpo em pontos" data-testid="design-size-pt" type="number" min="9" max="16" step="0.5" value={resolvedDesign.typography.sizePt} onChange={(event) => setTypographyOverride("sizePt", Number(event.currentTarget.value))} />
          </DesignOptionRow>
          <DesignOptionRow id="line-height" label="Entrelinha" inherited={String(inheritedDesign.typography.lineHeight)} overridden={overrides.typography?.lineHeight !== undefined} onRestore={() => restoreTypographyOverride("lineHeight")}>
            <input aria-label="Entrelinha" data-testid="design-line-height" type="number" min="1.2" max="2.2" step="0.05" value={resolvedDesign.typography.lineHeight} onChange={(event) => setTypographyOverride("lineHeight", Number(event.currentTarget.value))} />
          </DesignOptionRow>
          <DesignOptionRow id="alignment" label="Alinhamento" inherited={inheritedDesign.typography.alignment === "justify" ? "Justificado" : "À esquerda"} overridden={overrides.typography?.alignment !== undefined} onRestore={() => restoreTypographyOverride("alignment")}>
            <select aria-label="Alinhamento do corpo" data-testid="design-alignment" value={resolvedDesign.typography.alignment} onChange={(event) => setTypographyOverride("alignment", event.currentTarget.value)}>
              <option value="justify">Justificado</option><option value="left">À esquerda</option>
            </select>
          </DesignOptionRow>
          <DesignOptionRow id="indent" label="Recuo da primeira linha" inherited={`${inheritedDesign.typography.indentEm ?? 0} em`} overridden={overrides.typography?.indentEm !== undefined} onRestore={() => restoreTypographyOverride("indentEm")}>
            <input aria-label="Recuo da primeira linha em em" data-testid="design-indent-em" type="number" min="0" max="3" step="0.05" value={resolvedDesign.typography.indentEm ?? 0} onChange={(event) => setTypographyOverride("indentEm", Number(event.currentTarget.value))} />
          </DesignOptionRow>
          <DesignOptionRow id="spacing" label="Espaço entre parágrafos" inherited={`${inheritedDesign.typography.paragraphSpacingEm ?? 0} em`} overridden={overrides.typography?.paragraphSpacingEm !== undefined} onRestore={() => restoreTypographyOverride("paragraphSpacingEm")}>
            <input aria-label="Espaço entre parágrafos em em" data-testid="design-paragraph-spacing-em" type="number" min="0" max="2" step="0.05" value={resolvedDesign.typography.paragraphSpacingEm ?? 0} onChange={(event) => setTypographyOverride("paragraphSpacingEm", Number(event.currentTarget.value))} />
          </DesignOptionRow>
          <DesignOptionRow id="widows" label="Viúvas" inherited={String(inheritedDesign.typography.widows ?? 2)} overridden={overrides.typography?.widows !== undefined} onRestore={() => restoreTypographyOverride("widows")}>
            <input aria-label="Mínimo de linhas viúvas" data-testid="design-widows" type="number" min="1" max="3" step="1" value={resolvedDesign.typography.widows ?? 2} onChange={(event) => setTypographyOverride("widows", Number(event.currentTarget.value))} />
          </DesignOptionRow>
          <DesignOptionRow id="orphans" label="Órfãs" inherited={String(inheritedDesign.typography.orphans ?? 2)} overridden={overrides.typography?.orphans !== undefined} onRestore={() => restoreTypographyOverride("orphans")}>
            <input aria-label="Mínimo de linhas órfãs" data-testid="design-orphans" type="number" min="1" max="3" step="1" value={resolvedDesign.typography.orphans ?? 2} onChange={(event) => setTypographyOverride("orphans", Number(event.currentTarget.value))} />
          </DesignOptionRow>
          <DesignOptionRow id="color" label="Cor do texto" inherited={inheritedDesign.typography.color ?? "#000000"} overridden={overrides.typography?.color !== undefined} onRestore={() => restoreTypographyOverride("color")}>
            <input aria-label="Cor do corpo do texto" data-testid="design-text-color" type="color" value={resolvedDesign.typography.color ?? "#000000"} onChange={(event) => setTypographyOverride("color", event.currentTarget.value)} />
          </DesignOptionRow>
          <button type="button" className="secondary-button" data-testid="restore-all-design-overrides" disabled={!overrides.typography || Object.keys(overrides.typography).length === 0} onClick={() => setOverrides({})}>Restaurar tudo</button>
        </fieldset>}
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

function DesignOptionRow({ id, label, inherited, overridden, onRestore, children }: {
  id: string;
  label: string;
  inherited: string;
  overridden: boolean;
  onRestore: () => void;
  children: ReactNode;
}) {
  return <div className="design-option-row" data-testid={`design-option-${id}`}>
    <label className="design-option-label">{label}</label>
    {children}
    <span className="muted" data-testid={`design-option-state-${id}`}>{overridden ? "Valor personalizado" : `Herdado: ${inherited}`}</span>
    {overridden && <button type="button" className="text-button" data-testid={`restore-design-option-${id}`} onClick={onRestore}>Restaurar padrão</button>}
  </div>;
}
