"use client";

import { useEffect, useMemo, useState, useTransition, type InputHTMLAttributes, type ReactNode } from "react";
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
type HeadingLevel = "h1" | "h2" | "h3";
type HeadingProperty = "family" | "sizePt" | "weight" | "case" | "trackingEm" | "alignment" | "spaceBeforeEm" | "spaceAfterEm" | "color";
type ElementKey = "dropCap" | "sceneBreak" | "footnote" | "quote" | "dialogue";

export function PublicationDesigner({ bookId, initialDesign, initialOverrides, designNeedsRepair, templates, previewSectionHtml }: Props) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState<string>(initialDesign.templateId);
  const [formatId, setFormatId] = useState<string>(initialDesign.formatId);
  const [overrides, setOverrides] = useState<BookDesignOverrides>(initialOverrides);
  const [saving, setSaving] = useState(false);
  const [isRefreshing, startRefreshTransition] = useTransition();
  const [awaitingRefresh, setAwaitingRefresh] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (awaitingRefresh && !isRefreshing) {
      setAwaitingRefresh(false);
      setMessage("Configurações salvas.");
    }
  }, [awaitingRefresh, isRefreshing]);

  const template = templates.find(({ manifest }) => manifest.id === templateId);
  const format = BOOK_FORMATS.find((item) => item.id === formatId);
  const inheritedDesign = useMemo(() => {
    if (!template || !format) return null;
    return resolveDesign({ ...template, formatId });
  }, [format, formatId, template]);
  const resolvedDesign = useMemo(() => inheritedDesign ? applyBookDesignOverrides(inheritedDesign, overrides) : null, [inheritedDesign, overrides]);
  const sceneSymbol = overrides.elements?.sceneBreak?.symbol ?? template?.manifest.elements?.sceneBreak.symbol ?? "asterisks-3";
  const preview = useMemo(() => {
    if (!template || !format || !resolvedDesign) return { success: false as const, error: "Escolha um template e um formato disponíveis." };
    const css = generatePublicationCss(resolvedDesign);
    if (!css.success) return css;
    const scale = Math.min(1, 400 / (format.widthMm * 96 / 25.4));
    const cssPerScreenOnly = `@media screen { body { margin: 0; padding: 16px 0; background: #eeece5; } .preview-page { margin: 0 auto; transform: scale(${scale}); transform-origin: top center; box-shadow: 0 3px 18px #0002; } }`;
    const sceneHtml = sceneSymbol === "rule"
      ? previewSectionHtml.replace(/<p class="scene-break"[^>]*>.*?<\/p>/, '<hr class="scene-break" role="separator" aria-label="Separador de cena">')
      : previewSectionHtml.replace(/(<p class="scene-break"[^>]*>).*?(<\/p>)/, `$1${sceneSymbol === "asterisk" ? "*" : sceneSymbol === "em-dash" ? "—" : "* * *"}$2`);
    const srcDoc = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="/templates/"><style>${css.css}\n${cssPerScreenOnly}</style></head><body data-format-id="${format.id}" data-width-mm="${format.widthMm}" data-height-mm="${format.heightMm}"><main class="book-publication preview-page">${sceneHtml}</main></body></html>`;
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

  function setHeadingOverride(level: HeadingLevel, key: HeadingProperty, value: string | number) {
    if (value === "inherit") {
      restoreHeadingOverride(level, key);
      return;
    }
    setOverrides((current) => ({
      ...current,
      headings: {
        ...(current.headings ?? {}),
        [level]: { ...(current.headings?.[level] ?? {}), [key]: value },
      },
    }));
    setMessage("");
    setError("");
  }

  function restoreHeadingOverride(level: HeadingLevel, key: HeadingProperty) {
    setOverrides((current) => {
      const headings = { ...(current.headings ?? {}) };
      const levelValues = { ...(headings[level] ?? {}) } as Record<string, unknown>;
      delete levelValues[key];
      if (Object.keys(levelValues).length) headings[level] = levelValues as NonNullable<BookDesignOverrides["headings"]>[typeof level];
      else delete headings[level];
      if (Object.keys(headings).length) return { ...current, headings };
      const restored = { ...current };
      delete restored.headings;
      return restored;
    });
  }

  function setElementOverride(element: ElementKey, key: string, value: string | number | boolean) {
    setOverrides((current) => ({
      ...current,
      elements: { ...(current.elements ?? {}), [element]: { ...(current.elements?.[element] ?? {}), [key]: value } },
    } as BookDesignOverrides));
    setMessage(""); setError("");
  }

  function restoreElementOverride(element: ElementKey, key: string) {
    setOverrides((current) => {
      const elements = { ...(current.elements ?? {}) } as Record<string, Record<string, unknown>>;
      const values = { ...(elements[element] ?? {}) };
      delete values[key];
      if (Object.keys(values).length) elements[element] = values;
      else delete elements[element];
      if (Object.keys(elements).length) return { ...current, elements } as BookDesignOverrides;
      const result = { ...current }; delete result.elements; return result;
    });
  }

  function setMarginOverride(side: "top" | "right" | "bottom" | "left", value: number) {
    setOverrides((current) => ({ ...current, marginsMm: { ...(current.marginsMm ?? {}), [side]: value } }));
    setMessage("");
    setError("");
  }

  function restoreMarginOverride(side: "top" | "right" | "bottom" | "left") {
    setOverrides((current) => {
      const marginsMm = { ...(current.marginsMm ?? {}) };
      delete marginsMm[side];
      if (Object.keys(marginsMm).length) return { ...current, marginsMm };
      const restored = { ...current };
      delete restored.marginsMm;
      return restored;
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
        setAwaitingRefresh(true);
        startRefreshTransition(() => {
          router.refresh();
        });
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
            <NumericInput aria-label="Tamanho do corpo em pontos" data-testid="design-size-pt" value={resolvedDesign.typography.sizePt} min={9} max={16} step={0.5} onValidChange={(value) => setTypographyOverride("sizePt", value)} />
          </DesignOptionRow>
          <DesignOptionRow id="line-height" label="Entrelinha" inherited={String(inheritedDesign.typography.lineHeight)} overridden={overrides.typography?.lineHeight !== undefined} onRestore={() => restoreTypographyOverride("lineHeight")}>
            <NumericInput aria-label="Entrelinha" data-testid="design-line-height" value={resolvedDesign.typography.lineHeight} min={1.2} max={2.2} step={0.05} onValidChange={(value) => setTypographyOverride("lineHeight", value)} />
          </DesignOptionRow>
          <DesignOptionRow id="alignment" label="Alinhamento" inherited={inheritedDesign.typography.alignment === "justify" ? "Justificado" : "À esquerda"} overridden={overrides.typography?.alignment !== undefined} onRestore={() => restoreTypographyOverride("alignment")}>
            <select aria-label="Alinhamento do corpo" data-testid="design-alignment" value={resolvedDesign.typography.alignment} onChange={(event) => setTypographyOverride("alignment", event.currentTarget.value)}>
              <option value="justify">Justificado</option><option value="left">À esquerda</option>
            </select>
          </DesignOptionRow>
          <DesignOptionRow id="indent" label="Recuo da primeira linha" inherited={`${inheritedDesign.typography.indentEm ?? 0} em`} overridden={overrides.typography?.indentEm !== undefined} onRestore={() => restoreTypographyOverride("indentEm")}>
            <NumericInput aria-label="Recuo da primeira linha em em" data-testid="design-indent-em" value={resolvedDesign.typography.indentEm ?? 0} min={0} max={3} step={0.05} onValidChange={(value) => setTypographyOverride("indentEm", value)} />
          </DesignOptionRow>
          <DesignOptionRow id="spacing" label="Espaço entre parágrafos" inherited={`${inheritedDesign.typography.paragraphSpacingEm ?? 0} em`} overridden={overrides.typography?.paragraphSpacingEm !== undefined} onRestore={() => restoreTypographyOverride("paragraphSpacingEm")}>
            <NumericInput aria-label="Espaço entre parágrafos em em" data-testid="design-paragraph-spacing-em" value={resolvedDesign.typography.paragraphSpacingEm ?? 0} min={0} max={2} step={0.05} onValidChange={(value) => setTypographyOverride("paragraphSpacingEm", value)} />
          </DesignOptionRow>
          <DesignOptionRow id="widows" label="Viúvas" inherited={String(inheritedDesign.typography.widows ?? 2)} overridden={overrides.typography?.widows !== undefined} onRestore={() => restoreTypographyOverride("widows")}>
            <NumericInput aria-label="Mínimo de linhas viúvas" data-testid="design-widows" value={resolvedDesign.typography.widows ?? 2} min={1} max={3} step={1} integer onValidChange={(value) => setTypographyOverride("widows", value)} />
          </DesignOptionRow>
          <DesignOptionRow id="orphans" label="Órfãs" inherited={String(inheritedDesign.typography.orphans ?? 2)} overridden={overrides.typography?.orphans !== undefined} onRestore={() => restoreTypographyOverride("orphans")}>
            <NumericInput aria-label="Mínimo de linhas órfãs" data-testid="design-orphans" value={resolvedDesign.typography.orphans ?? 2} min={1} max={3} step={1} integer onValidChange={(value) => setTypographyOverride("orphans", value)} />
          </DesignOptionRow>
          <DesignOptionRow id="color" label="Cor do texto" inherited={inheritedDesign.typography.color ?? "#000000"} overridden={overrides.typography?.color !== undefined} onRestore={() => restoreTypographyOverride("color")}>
            <input aria-label="Cor do corpo do texto" data-testid="design-text-color" type="color" value={resolvedDesign.typography.color ?? "#000000"} onChange={(event) => setTypographyOverride("color", event.currentTarget.value)} />
          </DesignOptionRow>
          <button type="button" className="secondary-button" data-testid="restore-all-design-overrides" disabled={Object.keys(overrides).length === 0} onClick={() => setOverrides({})}>Restaurar tudo</button>
        </fieldset>}
        {inheritedDesign && template?.manifest.headings && <div className="book-heading-controls" data-testid="book-heading-controls">
          {(["h1", "h2", "h3"] as const).map((level) => {
            const inherited = template.manifest.headings![level];
            const value = overrides.headings?.[level];
            const headingColor = value?.color && value.color !== "inherit" ? value.color : inherited.color !== "inherit" ? inherited.color : inheritedDesign.typography.color ?? "#000000";
            return <fieldset className="design-text-controls" key={level} data-testid={`heading-controls-${level}`}>
              <legend>Título {level}</legend>
              <DesignOptionRow id={`heading-${level}-family`} label="Família" inherited={inherited.family} overridden={value?.family !== undefined} onRestore={() => restoreHeadingOverride(level, "family")}>
                <select aria-label={`Família ${level}`} data-testid={`heading-${level}-family`} value={value?.family ?? "inherit"} onChange={(event) => setHeadingOverride(level, "family", event.currentTarget.value)}>
                  <option value="inherit">Herdar do template</option>{BUNDLED_FONT_FAMILIES.map((familyName) => <option key={familyName} value={familyName}>{familyName}</option>)}
                </select>
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-size`} label="Tamanho (pt)" inherited={`${inherited.sizePt} pt`} overridden={value?.sizePt !== undefined} onRestore={() => restoreHeadingOverride(level, "sizePt")}>
                <NumericInput aria-label={`Tamanho ${level} em pontos`} data-testid={`heading-${level}-size-pt`} value={value?.sizePt ?? inherited.sizePt} min={9} max={36} step={0.5} onValidChange={(number) => setHeadingOverride(level, "sizePt", number)} />
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-weight`} label="Peso" inherited={String(inherited.weight)} overridden={value?.weight !== undefined} onRestore={() => restoreHeadingOverride(level, "weight")}>
                <select aria-label={`Peso ${level}`} data-testid={`heading-${level}-weight`} value={value?.weight ?? inherited.weight} onChange={(event) => setHeadingOverride(level, "weight", Number(event.currentTarget.value))}>
                  <option value="400">400</option><option value="600">600</option><option value="700">700</option>
                </select>
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-case`} label="Caixa" inherited={inherited.case === "uppercase" ? "Maiúsculas" : "Normal"} overridden={value?.case !== undefined} onRestore={() => restoreHeadingOverride(level, "case")}>
                <select aria-label={`Caixa ${level}`} data-testid={`heading-${level}-case`} value={value?.case ?? inherited.case} onChange={(event) => setHeadingOverride(level, "case", event.currentTarget.value)}>
                  <option value="none">Normal</option><option value="uppercase">Maiúsculas</option>
                </select>
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-tracking`} label="Tracking (em)" inherited={`${inherited.trackingEm} em`} overridden={value?.trackingEm !== undefined} onRestore={() => restoreHeadingOverride(level, "trackingEm")}>
                <NumericInput aria-label={`Tracking ${level} em`} data-testid={`heading-${level}-tracking-em`} value={value?.trackingEm ?? inherited.trackingEm} min={-0.1} max={0.2} step={0.005} onValidChange={(number) => setHeadingOverride(level, "trackingEm", number)} />
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-alignment`} label="Alinhamento" inherited="Herdar do template" overridden={value?.alignment !== undefined} onRestore={() => restoreHeadingOverride(level, "alignment")}>
                <select aria-label={`Alinhamento ${level}`} data-testid={`heading-${level}-alignment`} value={value?.alignment ?? "inherit"} onChange={(event) => setHeadingOverride(level, "alignment", event.currentTarget.value)}>
                  <option value="inherit">Herdar do template</option><option value="left">À esquerda</option><option value="center">Centralizado</option><option value="right">À direita</option>
                </select>
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-before`} label="Espaço antes (em)" inherited={`${inherited.spaceBeforeEm} em`} overridden={value?.spaceBeforeEm !== undefined} onRestore={() => restoreHeadingOverride(level, "spaceBeforeEm")}>
                <NumericInput aria-label={`Espaço antes de ${level} em`} data-testid={`heading-${level}-space-before-em`} value={value?.spaceBeforeEm ?? inherited.spaceBeforeEm} min={0} max={4} step={0.05} onValidChange={(number) => setHeadingOverride(level, "spaceBeforeEm", number)} />
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-after`} label="Espaço depois (em)" inherited={`${inherited.spaceAfterEm} em`} overridden={value?.spaceAfterEm !== undefined} onRestore={() => restoreHeadingOverride(level, "spaceAfterEm")}>
                <NumericInput aria-label={`Espaço depois de ${level} em`} data-testid={`heading-${level}-space-after-em`} value={value?.spaceAfterEm ?? inherited.spaceAfterEm} min={0} max={4} step={0.05} onValidChange={(number) => setHeadingOverride(level, "spaceAfterEm", number)} />
              </DesignOptionRow>
              <DesignOptionRow id={`heading-${level}-color`} label="Cor" inherited={inherited.color} overridden={value?.color !== undefined} onRestore={() => restoreHeadingOverride(level, "color")}>
                <input aria-label={`Cor ${level}`} data-testid={`heading-${level}-color`} type="color" value={headingColor} onChange={(event) => setHeadingOverride(level, "color", event.currentTarget.value)} />
              </DesignOptionRow>
            </fieldset>;
          })}
        </div>}
        {inheritedDesign && template?.manifest.elements && <fieldset className="design-text-controls" data-testid="book-element-controls">
          <legend>Elementos editoriais</legend>
          <DesignOptionRow id="drop-cap" label="Capitular" inherited={template.manifest.elements.dropCap.enabled ? "Ativada" : "Desativada"} overridden={overrides.elements?.dropCap?.enabled !== undefined} onRestore={() => restoreElementOverride("dropCap", "enabled")}>
            <select aria-label="Capitular" data-testid="design-drop-cap" value={String(overrides.elements?.dropCap?.enabled ?? template.manifest.elements.dropCap.enabled)} onChange={(event) => setElementOverride("dropCap", "enabled", event.currentTarget.value === "true")}><option value="true">Ativada</option><option value="false">Desativada</option></select>
          </DesignOptionRow>
          <DesignOptionRow id="scene-symbol" label="Símbolo do separador" inherited={template.manifest.elements.sceneBreak.symbol} overridden={overrides.elements?.sceneBreak?.symbol !== undefined} onRestore={() => restoreElementOverride("sceneBreak", "symbol")}>
            <select aria-label="Símbolo do separador" data-testid="design-scene-symbol" value={sceneSymbol} onChange={(event) => setElementOverride("sceneBreak", "symbol", event.currentTarget.value)}><option value="asterisks-3">* * *</option><option value="asterisk">*</option><option value="em-dash">—</option><option value="rule">Linha</option></select>
          </DesignOptionRow>
          <DesignOptionRow id="scene-spacing" label="Espaço do separador (em)" inherited={`${template.manifest.elements.sceneBreak.spacingEm} em`} overridden={overrides.elements?.sceneBreak?.spacingEm !== undefined} onRestore={() => restoreElementOverride("sceneBreak", "spacingEm")}>
            <NumericInput aria-label="Espaço do separador em em" data-testid="design-scene-spacing" value={overrides.elements?.sceneBreak?.spacingEm ?? template.manifest.elements.sceneBreak.spacingEm} min={0} max={4} step={0.05} onValidChange={(number) => setElementOverride("sceneBreak", "spacingEm", number)} />
          </DesignOptionRow>
          <DesignOptionRow id="scene-tracking" label="Espaço entre símbolos (em)" inherited={`${template.manifest.elements.sceneBreak.trackingEm} em`} overridden={overrides.elements?.sceneBreak?.trackingEm !== undefined} onRestore={() => restoreElementOverride("sceneBreak", "trackingEm")}>
            <NumericInput aria-label="Espaço entre símbolos em em" data-testid="design-scene-tracking" value={overrides.elements?.sceneBreak?.trackingEm ?? template.manifest.elements.sceneBreak.trackingEm} min={-0.1} max={1} step={0.01} onValidChange={(number) => setElementOverride("sceneBreak", "trackingEm", number)} />
          </DesignOptionRow>
          <DesignOptionRow id="footnote-size" label="Tamanho da nota (em)" inherited={`${template.manifest.elements.footnote.sizeEm} em`} overridden={overrides.elements?.footnote?.sizeEm !== undefined} onRestore={() => restoreElementOverride("footnote", "sizeEm")}>
            <NumericInput aria-label="Tamanho da nota em em" data-testid="design-footnote-size" value={overrides.elements?.footnote?.sizeEm ?? template.manifest.elements.footnote.sizeEm} min={0.75} max={1} step={0.01} onValidChange={(number) => setElementOverride("footnote", "sizeEm", number)} />
          </DesignOptionRow>
          <DesignOptionRow id="footnote-line-height" label="Entrelinha da nota" inherited={String(template.manifest.elements.footnote.lineHeight)} overridden={overrides.elements?.footnote?.lineHeight !== undefined} onRestore={() => restoreElementOverride("footnote", "lineHeight")}>
            <NumericInput aria-label="Entrelinha da nota" data-testid="design-footnote-line-height" value={overrides.elements?.footnote?.lineHeight ?? template.manifest.elements.footnote.lineHeight} min={1.2} max={2.2} step={0.05} onValidChange={(number) => setElementOverride("footnote", "lineHeight", number)} />
          </DesignOptionRow>
          <DesignOptionRow id="footnote-family" label="Família da nota" inherited={template.manifest.elements.footnote.family} overridden={overrides.elements?.footnote?.family !== undefined} onRestore={() => restoreElementOverride("footnote", "family")}>
            <select aria-label="Família da nota" data-testid="design-footnote-family" value={overrides.elements?.footnote?.family ?? "inherit"} onChange={(event) => { if (event.currentTarget.value === "inherit") restoreElementOverride("footnote", "family"); else setElementOverride("footnote", "family", event.currentTarget.value); }}><option value="inherit">Herdar do template</option>{BUNDLED_FONT_FAMILIES.map((family) => <option key={family} value={family}>{family}</option>)}</select>
          </DesignOptionRow>
          <DesignOptionRow id="footnote-color" label="Cor da nota" inherited={template.manifest.elements.footnote.color === "inherit" ? "Herdada do tema" : template.manifest.elements.footnote.color} overridden={overrides.elements?.footnote?.color !== undefined} onRestore={() => restoreElementOverride("footnote", "color")}>
            <input aria-label="Cor da nota" data-testid="design-footnote-color" type="color" value={overrides.elements?.footnote?.color ?? (template.manifest.elements.footnote.color === "inherit" ? inheritedDesign.typography.color ?? "#000000" : template.manifest.elements.footnote.color)} onChange={(event) => setElementOverride("footnote", "color", event.currentTarget.value)} />
          </DesignOptionRow>
          <DesignOptionRow id="footnote-border" label="Linha superior no PDF" inherited={template.manifest.elements.footnote.border === "top-rule" ? "Sim" : "Não"} overridden={overrides.elements?.footnote?.border !== undefined} onRestore={() => restoreElementOverride("footnote", "border")}>
            <select aria-label="Linha superior na nota de rodapé" data-testid="design-footnote-border" value={overrides.elements?.footnote?.border ?? template.manifest.elements.footnote.border} onChange={(event) => setElementOverride("footnote", "border", event.currentTarget.value)}><option value="top-rule">Sim</option><option value="none">Não</option></select>
          </DesignOptionRow>
          {(["quote", "dialogue"] as const).map((element) => {
            const values = overrides.elements?.[element];
            const title = element === "quote" ? "Citação" : "Diálogo";
            return <fieldset className="design-text-controls" key={element} data-testid={`design-${element}-controls`}><legend>{title}</legend>
              <DesignOptionRow id={`${element}-indent`} label="Recuo lateral (em)" inherited="Herdado do template" overridden={values?.indentEm !== undefined} onRestore={() => restoreElementOverride(element, "indentEm")}><NumericInput aria-label={`Recuo de ${title.toLowerCase()} em em`} data-testid={`design-${element}-indent`} value={values?.indentEm ?? 0} min={0} max={element === "quote" ? 4 : 3} step={0.05} onValidChange={(number) => setElementOverride(element, "indentEm", number)} /></DesignOptionRow>
              <DesignOptionRow id={`${element}-color`} label="Cor" inherited="Herdada do template" overridden={values?.color !== undefined} onRestore={() => restoreElementOverride(element, "color")}><input aria-label={`Cor de ${title.toLowerCase()}`} data-testid={`design-${element}-color`} type="color" value={values?.color ?? inheritedDesign.typography.color ?? "#000000"} onChange={(event) => setElementOverride(element, "color", event.currentTarget.value)} /></DesignOptionRow>
              <DesignOptionRow id={`${element}-alignment`} label="Alinhamento" inherited="Herdado do template" overridden={values?.alignment !== undefined} onRestore={() => restoreElementOverride(element, "alignment")}><select aria-label={`Alinhamento de ${title.toLowerCase()}`} data-testid={`design-${element}-alignment`} value={values?.alignment ?? "inherit"} onChange={(event) => { if (event.currentTarget.value === "inherit") restoreElementOverride(element, "alignment"); else setElementOverride(element, "alignment", event.currentTarget.value); }}><option value="inherit">Herdar</option><option value="left">Esquerda</option><option value="center">Centralizado</option><option value="right">Direita</option><option value="justify">Justificado</option></select></DesignOptionRow>
            </fieldset>;
          })}
        </fieldset>}
        {inheritedDesign && resolvedDesign && <fieldset className="design-text-controls" data-testid="book-margins-controls">
          <legend>Margens da página (mm)</legend>
          {([
            ["top", "Margem superior (mm)"],
            ["right", "Margem direita (mm)"],
            ["bottom", "Margem inferior (mm)"],
            ["left", "Margem esquerda (mm)"],
          ] as const).map(([side, label]) => (
            <DesignOptionRow key={side} id={`margin-${side}`} label={label} inherited={`${inheritedDesign.marginsMm[side]} mm`} overridden={overrides.marginsMm?.[side] !== undefined} onRestore={() => restoreMarginOverride(side)}>
              <NumericInput aria-label={label} data-testid={`design-margin-${side}`} value={resolvedDesign.marginsMm[side]} min={8} max={40} step={0.5} onValidChange={(value) => setMarginOverride(side, value)} />
            </DesignOptionRow>
          ))}
        </fieldset>}
        <button className="primary-button" type="button" disabled={saving || awaitingRefresh || isRefreshing || !preview.success} onClick={() => void saveDesign()}>{saving || awaitingRefresh || isRefreshing ? "Salvando…" : "Salvar diagramação"}</button>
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

function NumericInput({ value, min, max, step, integer = false, "data-testid": testId, onValidChange, ...props }: {
  value: number;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
  "data-testid": string;
  onValidChange: (value: number) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max" | "step">) {
  const [draft, setDraft] = useState(String(value));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!invalid) setDraft(String(value));
  }, [invalid, value]);
  const range = `${min}–${max}${integer ? " (número inteiro)" : ""}`;
  return <>
    <input {...props} data-testid={testId} data-step={step} type="text" inputMode="decimal" value={draft} aria-invalid={invalid} aria-describedby={invalid ? `${testId}-error` : undefined}
      onChange={(event) => {
        const text = event.currentTarget.value;
        setDraft(text);
        const normalized = text.trim();
        const number = normalized === "" ? Number.NaN : Number(normalized);
        const valid = Number.isFinite(number) && number >= min && number <= max && (!integer || Number.isInteger(number));
        setInvalid(!valid);
        if (valid) onValidChange(number);
      }} />
    {invalid && <span className="form-message save-error" role="alert" id={`${testId}-error`}>Informe um valor entre {range}.</span>}
  </>;
}
