import {
  BOOK_FORMATS,
  BookFormatIdSchema,
  BookInputSchema,
  BookSectionInputSchema,
  PrintMarginsSchema,
  TemplateIdSchema,
  TemplateManifestSchema,
  buildPrintCss,
  parseTemplateManifest,
  validateBookDocument,
  type TemplateManifest,
} from "@bookmaker/book-schema";
import { z } from "zod";

export const PUBLICATION_ENGINE_VERSION = "0.1.0";

export const BUNDLED_FONT_FAMILIES = ["Cormorant Garamond", "Lora", "Montserrat"] as const;
const BUNDLED_FONTS = {
  "Cormorant Garamond": "cormorant-garamond",
  Lora: "lora",
  Montserrat: "montserrat",
} as const;

const BookTextTypographyOverridesSchema = z.object({
  family: z.enum(BUNDLED_FONT_FAMILIES).nullable().optional(),
  sizePt: z.number().finite().min(9).max(16).nullable().optional(),
  lineHeight: z.number().finite().min(1.2).max(2.2).nullable().optional(),
  alignment: z.enum(["justify", "left"]).nullable().optional(),
  indentEm: z.number().finite().min(0).max(3).nullable().optional(),
  paragraphSpacingEm: z.number().finite().min(0).max(2).nullable().optional(),
  widows: z.number().int().min(1).max(3).nullable().optional(),
  orphans: z.number().int().min(1).max(3).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
}).strict();
const BookHeadingLevelOverridesSchema = z.object({
  family: z.enum(["inherit", ...BUNDLED_FONT_FAMILIES]).nullable().optional(),
  sizePt: z.number().finite().min(9).max(36).nullable().optional(),
  weight: z.union([z.literal(400), z.literal(600), z.literal(700)]).nullable().optional(),
  case: z.enum(["none", "uppercase"]).nullable().optional(),
  trackingEm: z.number().finite().min(-0.1).max(0.2).nullable().optional(),
  alignment: z.enum(["inherit", "left", "center", "right"]).nullable().optional(),
  spaceBeforeEm: z.number().finite().min(0).max(4).nullable().optional(),
  spaceAfterEm: z.number().finite().min(0).max(4).nullable().optional(),
  color: z.union([z.literal("inherit"), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).nullable().optional(),
}).strict();
const BookHeadingOverridesSchema = z.object({
  h1: BookHeadingLevelOverridesSchema.optional(),
  h2: BookHeadingLevelOverridesSchema.optional(),
  h3: BookHeadingLevelOverridesSchema.optional(),
}).strict();
const BookElementOverridesSchema = z.object({
  dropCap: z.object({ enabled: z.boolean().nullable().optional() }).strict().optional(),
  sceneBreak: z.object({ symbol: z.enum(["asterisks-3", "asterisk", "em-dash", "rule"]).nullable().optional(), spacingEm: z.number().finite().min(0).max(4).nullable().optional(), trackingEm: z.number().finite().min(-0.1).max(1).nullable().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional() }).strict().optional(),
  footnote: z.object({ sizeEm: z.number().finite().min(0.75).max(1).nullable().optional(), family: z.enum(["inherit", ...BUNDLED_FONT_FAMILIES]).nullable().optional(), lineHeight: z.number().finite().min(1.2).max(2.2).nullable().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(), border: z.enum(["none", "top-rule"]).nullable().optional() }).strict().optional(),
  quote: z.object({ indentEm: z.number().finite().min(0).max(4).nullable().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(), alignment: z.enum(["inherit", "left", "center", "right", "justify"]).nullable().optional() }).strict().optional(),
  dialogue: z.object({ indentEm: z.number().finite().min(0).max(3).nullable().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(), alignment: z.enum(["inherit", "left", "center", "right", "justify"]).nullable().optional() }).strict().optional(),
}).strict();
const MarginMmOverrideSchema = z.number().finite().min(8).max(40).nullable().optional();
const BookMarginsOverridesSchema = z.object({
  top: MarginMmOverrideSchema,
  right: MarginMmOverrideSchema,
  bottom: MarginMmOverrideSchema,
  left: MarginMmOverrideSchema,
}).strict();
export const BookDesignOverridesSchema = z.object({
  typography: BookTextTypographyOverridesSchema.optional(),
  headings: BookHeadingOverridesSchema.optional(),
  elements: BookElementOverridesSchema.optional(),
  marginsMm: BookMarginsOverridesSchema.optional(),
}).strict();
export type BookDesignOverrides = z.infer<typeof BookDesignOverridesSchema>;

const TypographySchema = z.object({
  family: z.string().min(1).max(100).regex(/^[A-Za-z0-9 ,"'-]+$/),
  sizePt: z.number().finite().min(9).max(16),
  lineHeight: z.number().finite().min(1.2).max(2.2),
  alignment: z.enum(["justify", "left"]),
  indentEm: z.number().finite().min(0).max(3).optional(),
  paragraphSpacingEm: z.number().finite().min(0).max(2).optional(),
  widows: z.number().int().min(1).max(3).optional(),
  orphans: z.number().int().min(1).max(3).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
}).strict();

const DesignTypographyOverrideSchema = z.object({
  family: z.enum(BUNDLED_FONT_FAMILIES).optional(),
  sizePt: z.number().finite().min(9).max(16).optional(),
  lineHeight: z.number().finite().min(1.2).max(2.2).optional(),
  alignment: z.enum(["justify", "left"]).optional(),
  indentEm: z.number().finite().min(0).max(3).optional(),
  paragraphSpacingEm: z.number().finite().min(0).max(2).optional(),
  widows: z.number().int().min(1).max(3).optional(),
  orphans: z.number().int().min(1).max(3).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
}).strict();
export const DesignAdjustmentSchema = z.object({
  formatId: BookFormatIdSchema.optional(),
  marginsMm: PrintMarginsSchema.partial().strict().optional(),
  typography: DesignTypographyOverrideSchema.optional(),
}).strict();
export type DesignAdjustment = z.infer<typeof DesignAdjustmentSchema>;

export const ResolvedDesignV2Schema = z.object({
  schemaVersion: z.literal(2),
  templateId: TemplateIdSchema,
  formatId: BookFormatIdSchema,
  widthMm: z.number().finite().positive(),
  heightMm: z.number().finite().positive(),
  marginsMm: PrintMarginsSchema,
  typography: TypographySchema,
  manifest: TemplateManifestSchema,
  themeCss: z.string().min(1).max(200_000),
}).strict().superRefine((design, context) => {
  if (design.templateId !== design.manifest.id) context.addIssue({ code: "custom", path: ["manifest", "id"], message: "O manifesto não corresponde ao template resolvido." });
  if (!design.manifest.supportedFormats.includes(design.formatId)) context.addIssue({ code: "custom", path: ["formatId"], message: "Formato incompatível com o template." });
  const format = BOOK_FORMATS.find(({ id }) => id === design.formatId);
  if (!format || format.widthMm !== design.widthMm || format.heightMm !== design.heightMm) context.addIssue({ code: "custom", path: ["widthMm"], message: "As dimensões não correspondem ao formato." });
});

export const ResolvedDesignSchema = z.object({
  schemaVersion: z.literal(3),
  templateId: TemplateIdSchema,
  formatId: BookFormatIdSchema,
  widthMm: z.number().finite().positive(),
  heightMm: z.number().finite().positive(),
  marginsMm: PrintMarginsSchema,
  typography: TypographySchema,
  manifest: TemplateManifestSchema,
  themeCss: z.string().min(1).max(200_000),
  bookOverrides: BookDesignOverridesSchema.optional(),
}).strict().superRefine((design, context) => {
  if (design.templateId !== design.manifest.id) context.addIssue({ code: "custom", path: ["manifest", "id"], message: "O manifesto não corresponde ao template resolvido." });
  if (!design.manifest.supportedFormats.includes(design.formatId)) context.addIssue({ code: "custom", path: ["formatId"], message: "Formato incompatível com o template." });
  const format = BOOK_FORMATS.find(({ id }) => id === design.formatId);
  if (!format || format.widthMm !== design.widthMm || format.heightMm !== design.heightMm) context.addIssue({ code: "custom", path: ["widthMm"], message: "As dimensões não correspondem ao formato." });
});
export type ResolvedDesignV2 = z.infer<typeof ResolvedDesignV2Schema>;
export type ResolvedDesign = z.infer<typeof ResolvedDesignSchema>;

export function upgradeResolvedDesignV2(design: unknown): ResolvedDesign {
  const parsed = ResolvedDesignV2Schema.safeParse(design);
  if (!parsed.success) {
    const details = parsed.error.issues.map(({ path, message }) => `${path.join(".") || "design"}: ${message}`).join("; ");
    throw new Error(`O design resolvido v2 está corrompido: ${details}`);
  }
  return ResolvedDesignSchema.parse({ ...parsed.data, schemaVersion: 3 });
}

export function parseResolvedDesignCompatible(input: unknown): ResolvedDesign {
  if (input && typeof input === "object" && !Array.isArray(input) && (input as Record<string, unknown>).schemaVersion === 2) {
    return upgradeResolvedDesignV2(input);
  }
  if (input && typeof input === "object" && !Array.isArray(input) && (input as Record<string, unknown>).schemaVersion === 3) {
    const parsed = ResolvedDesignSchema.safeParse(input);
    if (!parsed.success) {
      const details = parsed.error.issues.map(({ path, message }) => `${path.join(".") || "design"}: ${message}`).join("; ");
      throw new Error(`O design resolvido v3 está corrompido: ${details}`);
    }
    return parsed.data;
  }
  throw new Error("O design resolvido precisa usar a versão v2 ou v3.");
}

const SectionSchema = BookSectionInputSchema.extend({
  id: z.string().trim().min(1).max(128),
  position: z.number().int().nonnegative(),
}).strict();
const PublicationBookSchema = BookInputSchema.extend({
  language: z.string().trim().regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/),
  sections: z.array(SectionSchema).max(10_000),
}).strict().superRefine(({ sections }, context) => {
  const positions = new Set<number>();
  const ids = new Set<string>();
  for (const [index, section] of sections.entries()) {
    if (positions.has(section.position)) context.addIssue({ code: "custom", path: ["sections", index, "position"], message: "A posição da seção está duplicada." });
    if (ids.has(section.id)) context.addIssue({ code: "custom", path: ["sections", index, "id"], message: "O identificador da seção está duplicado." });
    positions.add(section.position);
    ids.add(section.id);
  }
});
export type PublicationBook = z.input<typeof PublicationBookSchema>;

export type TemplateDesign = {
  manifest: TemplateManifest;
  themeCss: string;
  formatId?: unknown;
};

export type PublicationSection = {
  id: string;
  type: z.infer<typeof BookSectionInputSchema>["type"];
  title: string;
  position: number;
  content: unknown;
};

export type DocumentValidationMode = "strict" | "tolerant";

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map(({ path, message }) => `${path.join(".") || label}: ${message}`).join("; ");
    throw new Error(`${label} inválido: ${details}`);
  }
  return result.data;
}

export function resolveDesign(templateInput: TemplateDesign, bookAdjustmentsInput?: unknown, sectionAdjustmentsInput?: unknown): ResolvedDesign {
  const manifest = parseTemplateManifest(templateInput.manifest);
  if (manifest.id !== templateInput.manifest.id) throw new Error("O manifesto não corresponde ao template selecionado.");
  if (typeof templateInput.themeCss !== "string" || !templateInput.themeCss.trim() || templateInput.themeCss.length > 200_000) throw new Error("O CSS do template está vazio ou excede o limite permitido.");

  const book = parseOrThrow(DesignAdjustmentSchema, bookAdjustmentsInput ?? {}, "Ajustes do livro");
  const section = parseOrThrow(DesignAdjustmentSchema, sectionAdjustmentsInput ?? {}, "Ajustes da seção");
  const initialFormat = parseOrThrow(BookFormatIdSchema, templateInput.formatId ?? "A5", "Formato do template");
  const formatId = section.formatId ?? book.formatId ?? initialFormat;
  if (!manifest.supportedFormats.includes(formatId)) throw new Error("O template não oferece suporte ao formato selecionado.");
  const format = BOOK_FORMATS.find((item) => item.id === formatId);
  if (!format) throw new Error("Formato físico desconhecido.");

  const marginsMm = parseOrThrow(PrintMarginsSchema, {
    ...manifest.defaultMarginsMm[formatId],
    ...(book.marginsMm ?? {}),
    ...(section.marginsMm ?? {}),
  }, "Margens");
  const typography = parseOrThrow(TypographySchema, {
    ...manifest.typography,
    ...(book.typography ?? {}),
    ...(section.typography ?? {}),
  }, "Tipografia");
  if (!Object.hasOwn(BUNDLED_FONTS, typography.family.split(",", 1)[0]?.trim() ?? "")) throw new Error("A família tipográfica não tem fontes empacotadas para publicação.");

  const bookTypographyOverrides = book.typography;
  const bookMarginsOverrides = book.marginsMm;
  const initialOverrides: BookDesignOverrides = {
    ...(bookTypographyOverrides && Object.keys(bookTypographyOverrides).length > 0 ? { typography: bookTypographyOverrides } : {}),
    ...(bookMarginsOverrides && Object.keys(bookMarginsOverrides).length > 0 ? { marginsMm: bookMarginsOverrides } : {}),
  };
  return {
    schemaVersion: 3,
    templateId: manifest.id,
    formatId,
    widthMm: format.widthMm,
    heightMm: format.heightMm,
    marginsMm,
    typography,
    manifest,
    themeCss: templateInput.themeCss,
    ...(Object.keys(initialOverrides).length > 0 ? { bookOverrides: initialOverrides } : {}),
  };
}

export function applyBookDesignOverrides(designInput: unknown, overridesInput: unknown): ResolvedDesign {
  const design = parseResolvedDesignCompatible(designInput);
  const overrides = parseOrThrow(BookDesignOverridesSchema, overridesInput ?? {}, "Overrides do livro");
  const typographyOverrides = overrides.typography ?? {};
  const inherited = design.manifest.typography;
  const typography = { ...design.typography };
  for (const key of Object.keys(design.bookOverrides?.typography ?? {}) as Array<keyof NonNullable<BookDesignOverrides["typography"]>>) {
    const inheritedValue = inherited[key as keyof typeof inherited];
    if (inheritedValue === undefined) delete typography[key as keyof typeof typography];
    else Object.assign(typography, { [key]: inheritedValue });
  }
  for (const key of Object.keys(typographyOverrides) as Array<keyof typeof typographyOverrides>) {
    const value = typographyOverrides[key];
    if (value === null || value === undefined) {
      const inheritedValue = inherited[key as keyof typeof inherited];
      if (inheritedValue === undefined) delete typography[key as keyof typeof typography];
      else Object.assign(typography, { [key]: inheritedValue });
    } else Object.assign(typography, { [key]: value });
  }
  const normalized = Object.fromEntries(Object.entries(typographyOverrides).filter(([, value]) => value !== null && value !== undefined));
  const normalizedHeadings: NonNullable<BookDesignOverrides["headings"]> = {};
  for (const level of ["h1", "h2", "h3"] as const) {
    const values = overrides.headings?.[level];
    if (!values) continue;
    const entries = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null && value !== undefined && value !== "inherit"));
    if (Object.keys(entries).length) Object.assign(normalizedHeadings, { [level]: entries });
  }
  const normalizedElements: NonNullable<BookDesignOverrides["elements"]> = {};
  for (const name of ["dropCap", "sceneBreak", "footnote", "quote", "dialogue"] as const) {
    const values = overrides.elements?.[name];
    if (!values) continue;
    const entries = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null && value !== undefined));
    if (Object.keys(entries).length) Object.assign(normalizedElements, { [name]: entries });
  }
  const marginOverrides = overrides.marginsMm ?? {};
  const inheritedMargins = design.manifest.defaultMarginsMm[design.formatId];
  const marginsMm = { ...inheritedMargins };
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const value = marginOverrides[side];
    if (value !== null && value !== undefined) marginsMm[side] = value;
  }
  const normalizedMargins = Object.fromEntries(Object.entries(marginOverrides).filter(([, value]) => value !== null && value !== undefined));
  const bookOverrides: BookDesignOverrides = {
    ...(Object.keys(normalized).length ? { typography: normalized } : {}),
    ...(Object.keys(normalizedHeadings).length ? { headings: normalizedHeadings } : {}),
    ...(Object.keys(normalizedElements).length ? { elements: normalizedElements } : {}),
    ...(Object.keys(normalizedMargins).length ? { marginsMm: normalizedMargins } : {}),
  };
  const result = { ...design, typography, marginsMm };
  if (Object.keys(bookOverrides).length) Object.assign(result, { bookOverrides });
  else delete (result as { bookOverrides?: BookDesignOverrides }).bookOverrides;
  return ResolvedDesignSchema.parse(result);
}

export function generatePublicationCss(input: unknown): { success: true; css: string } | { success: false; error: string } {
  const parsed = ResolvedDesignSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "O design resolvido é inválido." };
  const design = parsed.data;
  const base = buildTemplateCss(design);
  if (!base.success) return base;
  const { family, sizePt, lineHeight, alignment } = design.typography;
  const headingFamilies = Object.values(design.bookOverrides?.headings ?? {})
    .flatMap(({ family: headingFamily }) => headingFamily && headingFamily !== "inherit" ? [headingFamily] : []);
  const fontCss = [...new Set([family, ...headingFamilies])].map(buildBundledFontCss).filter(Boolean).join("\n");
  const dropCapEnabled = design.bookOverrides?.elements?.dropCap?.enabled ?? design.manifest.elements?.dropCap.enabled ?? design.templateId === "classic-novel";
  const dropCapCss = dropCapEnabled
    ? ".book-publication .chapter-opening-paragraph::first-letter { float: left; font-size: 2.8em; line-height: .85; padding: .08em .08em 0 0; }"
    : "";
  const editorialCss = `
:root { --book-font-family: ${family}; --book-font-size: ${sizePt}pt; --book-line-height: ${lineHeight}; --book-text-alignment: ${alignment}; }
html { font-family: var(--book-font-family); font-size: var(--book-font-size); }
body.book-publication { margin: 0; }
.book-publication { font-family: var(--book-font-family); font-size: var(--book-font-size); line-height: var(--book-line-height); text-align: var(--book-text-alignment); }
.book-publication p { widows: 2; orphans: 2; }
.book-publication pre, .book-publication code { font-family: inherit; font-size: inherit; }
.book-publication .scene-break { text-align: center; }
.title-page { page: title; break-after: page; min-height: 70vh; display: flex; flex-direction: column; justify-content: center; text-align: center; }
.table-of-contents { page: contents; break-before: page; break-after: page; }
.table-of-contents a { display: block; }
.table-of-contents a::after { content: leader('.') target-counter(attr(href), page); }
.book-section.chapter { page: chapter; break-before: page; counter-reset: footnote; }
.book-section.part { break-before: page; }
.book-section.copyright, .book-section.dedication, .book-section.epigraph, .book-section.epilogue, .book-section.acknowledgments, .book-section.about-author, .book-section.appendix { break-before: page; }
 .book-publication .footnote { float: footnote; footnote-policy: keep; font-family: ${family}; font-size: .85em; line-height: var(--book-line-height); }
.book-publication .footnote::footnote-call { content: counter(footnote); font-family: ${family}; font-size: .75em; vertical-align: super; }
.book-publication .footnote::footnote-marker { content: counter(footnote) ". "; font-family: ${family}; list-style-position: outside; }
@page { @footnote { border-top: 1px solid currentColor; padding-top: .4em; font-family: ${family}; font-size: .85em; line-height: var(--book-line-height); } }
@media screen {
  .book-publication .footnote { float: none; font-size: .85em; vertical-align: baseline; }
  .book-publication .footnote::before { content: " [nota: "; font-size: .85em; }
  .book-publication .footnote::after { content: "] "; font-size: .85em; }
}
@page { @bottom-center { content: counter(page); font-family: ${family}; font-size: 9pt; } }
@page:first { @bottom-center { content: none; } }
@page title { @bottom-center { content: none; } }
@page contents { @bottom-center { content: counter(page); } }
@page chapter { @bottom-center { content: counter(page); } }`;
  const overrideCss = buildBookTypographyOverrideCss(design.bookOverrides?.typography);
  const headingOverrideCss = buildBookHeadingOverrideCss(design.bookOverrides?.headings);
  const elementsCss = buildBookElementOverrideCss(design.bookOverrides?.elements);
  return { success: true, css: `${fontCss}\n${base.css}\n${editorialCss}\n${dropCapCss}${overrideCss ? `\n${overrideCss}` : ""}${headingOverrideCss ? `\n${headingOverrideCss}` : ""}${elementsCss ? `\n${elementsCss}` : ""}` };
}

function buildBookElementOverrideCss(elements: BookDesignOverrides["elements"]): string {
  if (!elements) return "";
  const rules: string[] = [];
  if (elements.sceneBreak) {
    const scene = elements.sceneBreak;
    const declarations = [scene.spacingEm != null ? `margin: ${scene.spacingEm}em 0` : "", scene.trackingEm != null ? `letter-spacing: ${scene.trackingEm}em` : "", scene.color ? `color: ${scene.color}` : ""].filter(Boolean);
    if (declarations.length) rules.push(`.book-publication .scene-break { ${declarations.join("; ")}; }`);
  }
  if (elements.footnote) {
    const note = elements.footnote;
    const declarations = [note.sizeEm != null ? `font-size: ${note.sizeEm}em` : "", note.lineHeight != null ? `line-height: ${note.lineHeight}` : "", note.family && note.family !== "inherit" ? `font-family: '${note.family}'` : "", note.color ? `color: ${note.color}` : ""].filter(Boolean);
    if (declarations.length) rules.push(`.book-publication .footnote { ${declarations.join("; ")}; }`);
    if (note.border) rules.push(`@page { @footnote { border-top: ${note.border === "top-rule" ? "1px solid currentColor" : "0"}; } }`);
  }
  for (const element of ["quote", "dialogue"] as const) {
    const value = elements[element];
    if (!value) continue;
    const selector = element === "quote" ? ".book-publication blockquote" : ".book-publication p.dialogue";
    const declarations = [value.indentEm != null ? `margin-left: ${value.indentEm}em; margin-right: ${value.indentEm}em` : "", value.color ? `color: ${value.color}` : "", value.alignment && value.alignment !== "inherit" ? `text-align: ${value.alignment}` : ""].filter(Boolean);
    if (declarations.length) rules.push(`${selector} { ${declarations.join("; ")}; }`);
  }
  return rules.join("\n");
}

function buildBookHeadingOverrideCss(overrides: BookDesignOverrides["headings"]): string {
  if (!overrides) return "";
  const rules = (["h1", "h2", "h3"] as const).flatMap((level) => {
    const value = overrides[level];
    if (!value) return [];
    const declarations = [
      value.family && value.family !== "inherit" ? `font-family: '${value.family}'` : "",
      value.sizePt !== undefined && value.sizePt !== null ? `font-size: ${value.sizePt}pt` : "",
      value.weight !== undefined && value.weight !== null ? `font-weight: ${value.weight}` : "",
      value.case ? `text-transform: ${value.case}` : "",
      value.trackingEm !== undefined && value.trackingEm !== null ? `letter-spacing: ${value.trackingEm}em` : "",
      value.alignment && value.alignment !== "inherit" ? `text-align: ${value.alignment}` : "",
      value.spaceBeforeEm !== undefined && value.spaceBeforeEm !== null ? `margin-top: ${value.spaceBeforeEm}em` : "",
      value.spaceAfterEm !== undefined && value.spaceAfterEm !== null ? `margin-bottom: ${value.spaceAfterEm}em` : "",
      value.color && value.color !== "inherit" ? `color: ${value.color}` : "",
    ].filter(Boolean);
    return declarations.length ? [`.book-publication ${level} { ${declarations.join("; ")}; }`] : [];
  });
  return rules.join("\n");
}

function buildBookTypographyOverrideCss(overrides: BookDesignOverrides["typography"]): string {
  if (!overrides) return "";
  const declarations = (values: Array<[string, string | number | null | undefined]>) =>
    values.filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== null)
      .map(([property, value]) => `${property}: ${value}`).join("; ");
  const common = declarations([
    ["text-indent", overrides.indentEm === undefined ? undefined : `${overrides.indentEm}em`],
  ]);
  const paragraphs = declarations([
    ["margin-bottom", overrides.paragraphSpacingEm === undefined ? undefined : `${overrides.paragraphSpacingEm}em`],
  ]);
  const pagination = declarations([
    ["widows", overrides.widows],
    ["orphans", overrides.orphans],
  ]);
  const rootColor = overrides.color === undefined ? "" : `\n.book-publication { color: ${overrides.color}; }`;
  const paragraphRules = [
    common ? `.book-publication p:not(.chapter-opening-paragraph):not(.dialogue):not(.scene-break) { ${common}; }` : "",
    paragraphs ? `.book-publication p:not(.scene-break) { ${paragraphs}; }` : "",
    pagination ? `.book-publication p { ${pagination}; }` : "",
  ].filter(Boolean).join("\n");
  return [rootColor, paragraphRules].filter(Boolean).join("\n");
}

function buildBundledFontCss(familyWithFallback: string): string {
  const family = familyWithFallback.split(",", 1)[0]?.trim() ?? "";
  const directory = BUNDLED_FONTS[family as keyof typeof BUNDLED_FONTS];
  if (!directory) return "";
  const unicodeRanges = {
    latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    "latin-ext": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  } as const;
  return Object.entries(unicodeRanges).flatMap(([subset, range]) => [400, 700].flatMap((weight) => ["normal", "italic"].map((style) =>
    `@font-face { font-family: '${family}'; font-style: ${style}; font-weight: ${weight}; font-display: swap; src: url(./fonts/${directory}/${subset}-${weight}-${style}.woff2) format('woff2'); unicode-range: ${range}; }`,
  ))).join("\n");
}

export function listPublicationFontAssets(input: unknown): string[] {
  const parsed = ResolvedDesignSchema.safeParse(input);
  if (!parsed.success) throw new Error("O design resolvido é inválido.");
  const families = [
    parsed.data.typography.family.split(",", 1)[0]?.trim() ?? "",
    ...Object.values(parsed.data.bookOverrides?.headings ?? {}).flatMap(({ family }) => family && family !== "inherit" ? [family] : []),
  ];
  const directories = [...new Set(families)].map((family) => BUNDLED_FONTS[family as keyof typeof BUNDLED_FONTS]);
  if (directories.some((directory) => !directory)) throw new Error("A família tipográfica não tem fontes empacotadas para publicação.");
  return [...new Set(directories)].flatMap((directory) => ["latin", "latin-ext"].flatMap((subset) => [400, 700].flatMap((weight) => ["normal", "italic"].map((style) =>
    `${directory}/${subset}-${weight}-${style}.woff2`,
  ))));
}

function buildTemplateCss(design: ResolvedDesign): { success: true; css: string } | { success: false; error: string } {
  return buildPrintCss({ templateId: design.templateId, formatId: design.formatId, marginsMm: design.marginsMm }, design.manifest, design.themeCss);
}

export function compileBookToHtml(input: unknown, sceneBreakSymbol: "asterisks-3" | "asterisk" | "em-dash" | "rule" = "asterisks-3"): string {
  const book = parseOrThrow(PublicationBookSchema, input, "Livro");
  const sections = [...book.sections].sort((left, right) => left.position - right.position);
  const chapters = sections.filter(({ type }) => type === "CHAPTER");
  const chapterIds = new Map(chapters.map((section, index) => [section.id, `chapter-${index + 1}`]));
  const htmlSections = sections.map((section) => {
    if (section.type === "TITLE_PAGE") return renderTitlePage(book);
    if (section.type === "TABLE_OF_CONTENTS") return renderTableOfContents(chapters, chapterIds);
    const chapterId = chapterIds.get(section.id);
    return renderPublicationSection({ ...section, id: chapterId ?? `section-${section.position}` }, "strict", sceneBreakSymbol);
  }).join("");
  const title = escapeHtml(book.title);
  return `<!doctype html><html lang="${escapeAttribute(book.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main class="book-publication">${htmlSections}</main></body></html>`;
}

export function renderPublicationSection(input: PublicationSection, mode: DocumentValidationMode = "strict", sceneBreakSymbol: "asterisks-3" | "asterisk" | "em-dash" | "rule" = "asterisks-3"): string {
  const section = parseOrThrow(SectionSchema, input, "Seção");
  const result = validateBookDocument(section.content, mode);
  if (!result.success) throw new Error(`Documento inválido na seção ${section.position}: ${result.issues.map(({ path, problem }) => `${path} (${problem})`).join(", ")}`);
  const chapter = section.type === "CHAPTER";
  const className = section.type.toLowerCase().replaceAll("_", "-");
  const headingTag = section.type === "SECTION" ? "h2" : "h1";
  const body = renderChildren(result.data.content, chapter, sceneBreakSymbol);
  return `<section class="book-section ${className}" id="${escapeAttribute(section.id)}" role="doc-${chapter ? "chapter" : "section"}"><header><${headingTag}>${escapeHtml(section.title)}</${headingTag}></header>${body}</section>`;
}

function renderTitlePage(book: z.infer<typeof BookInputSchema>): string {
  return `<section id="title-page" class="title-page" role="doc-titlepage"><h1>${escapeHtml(book.title)}</h1>${book.subtitle ? `<p class="book-subtitle">${escapeHtml(book.subtitle)}</p>` : ""}<p class="book-author">${escapeHtml(book.author)}</p></section>`;
}

function renderTableOfContents(chapters: z.infer<typeof SectionSchema>[], chapterIds: Map<string, string>): string {
  const entries = chapters.map((chapter) => `<li><a href="#${escapeAttribute(chapterIds.get(chapter.id) ?? "")}">${escapeHtml(chapter.title)}</a></li>`).join("");
  return `<nav id="table-of-contents" class="table-of-contents" aria-label="Sumário" role="doc-toc"><h1>Sumário</h1><ol>${entries}</ol></nav>`;
}

function renderChildren(children: Record<string, unknown>[], chapter: boolean, sceneBreakSymbol: "asterisks-3" | "asterisk" | "em-dash" | "rule"): string {
  const openingIndex = chapter ? children.findIndex((node) => node.type === "paragraph" && !paragraphStartsWithDialogue(node)) : -1;
  return children.map((node, index) => renderNode(node, index === openingIndex, sceneBreakSymbol)).join("");
}

function renderNode(node: Record<string, unknown>, openingParagraph = false, sceneBreakSymbol: "asterisks-3" | "asterisk" | "em-dash" | "rule" = "asterisks-3"): string {
  const attrs = node.attrs && typeof node.attrs === "object" ? node.attrs as Record<string, unknown> : {};
  const children = Array.isArray(node.content) ? node.content.map((child) => renderNode(child as Record<string, unknown>, false, sceneBreakSymbol)).join("") : "";
  switch (node.type) {
    case "doc": return children;
    case "text": return renderText(node);
    case "paragraph": {
      const classes = [openingParagraph ? "chapter-opening-paragraph" : "", paragraphStartsWithDialogue(node) ? "dialogue" : ""].filter(Boolean).join(" ");
      return `<p${classes ? ` class="${classes}"` : ""}>${children}</p>`;
    }
    case "heading": {
      const level = Number(attrs.level ?? 1);
      return `<h${level}>${children}</h${level}>`;
    }
    case "blockquote": return `<blockquote>${children}</blockquote>`;
    case "bulletList": return `<ul>${children}</ul>`;
    case "orderedList": {
      const start = Number.isSafeInteger(Number(attrs.start)) && Number(attrs.start) > 0 ? ` start="${Number(attrs.start)}"` : "";
      return `<ol${start}>${children}</ol>`;
    }
    case "listItem": return `<li>${children}</li>`;
    case "codeBlock": return `<pre><code>${children}</code></pre>`;
    case "hardBreak": return "<br>";
    case "horizontalRule": return "<hr>";
    case "sceneBreak": return sceneBreakSymbol === "rule" ? `<hr class="scene-break" role="separator" aria-label="Separador de cena">` : `<p class="scene-break" role="separator" aria-label="Separador de cena">${sceneBreakSymbol === "asterisk" ? "*" : sceneBreakSymbol === "em-dash" ? "—" : "* * *"}</p>`;
    case "image": return renderImage(attrs);
    case "footnote": {
      const note = typeof attrs.text === "string" ? attrs.text : "";
      return `<span class="footnote" role="doc-footnote">${escapeHtml(note)}</span>`;
    }
    default: throw new Error("Documento contém um nó que não é permitido pelo compilador.");
  }
}

function paragraphStartsWithDialogue(node: Record<string, unknown>): boolean {
  return node.type === "paragraph" && textContent(node).trimStart().startsWith("—");
}

function textContent(node: Record<string, unknown>): string {
  return `${typeof node.text === "string" ? node.text : ""}${Array.isArray(node.content) ? node.content.map((child) => textContent(child as Record<string, unknown>)).join("") : ""}`;
}

function renderText(node: Record<string, unknown>): string {
  let text = escapeHtml(typeof node.text === "string" ? node.text : "");
  const marks = Array.isArray(node.marks) ? node.marks as Array<{ type: string; attrs?: Record<string, unknown> }> : [];
  for (const mark of marks) {
    switch (mark.type) {
      case "bold": text = `<strong>${text}</strong>`; break;
      case "italic": text = `<em>${text}</em>`; break;
      case "strike": text = `<s>${text}</s>`; break;
      case "code": text = `<code>${text}</code>`; break;
      case "underline": text = `<u>${text}</u>`; break;
      case "link": text = renderLink(text, mark.attrs?.href); break;
      case "editorialNote": break;
      default: throw new Error("Documento contém uma marca que não é permitida pelo compilador.");
    }
  }
  return text;
}

function renderLink(content: string, rawHref: unknown): string {
  if (typeof rawHref !== "string" || /[\u0000-\u0020]/.test(rawHref) || rawHref.startsWith("//")) throw new Error("O link não usa um esquema permitido.");
  const isWeb = /^https?:\/\//i.test(rawHref);
  if (isWeb) {
    let url: URL;
    try { url = new URL(rawHref); } catch { throw new Error("O link não é uma URL válida."); }
    if (url.username || url.password) throw new Error("Links com credenciais embutidas não são permitidos.");
  } else if (!/^(?:mailto:[^\s]+|\/(?!\/)[^\s]*|#[^\s]*)$/i.test(rawHref)) {
    throw new Error("O link não usa um esquema permitido.");
  }
  return `<a href="${escapeAttribute(rawHref)}"${isWeb ? " rel=\"noopener noreferrer\"" : ""}>${content}</a>`;
}

function renderImage(attrs: Record<string, unknown>): string {
  const src = attrs.src;
  if (typeof src !== "string") throw new Error("Imagem sem endereço HTTPS.");
  let url: URL;
  try { url = new URL(src); } catch { throw new Error("Imagem com endereço inválido."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Imagens remotas precisam usar HTTPS sem credenciais.");
  const alt = typeof attrs.alt === "string" ? attrs.alt : "";
  const title = typeof attrs.title === "string" ? ` title="${escapeAttribute(attrs.title)}"` : "";
  return `<img src="${escapeAttribute(url.href)}" alt="${escapeAttribute(alt)}"${title} referrerpolicy="no-referrer">`;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function escapeAttribute(value: string): string { return escapeHtml(value); }

