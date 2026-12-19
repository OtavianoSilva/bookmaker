import { z } from "zod";

export const BOOK_TEMPLATE_IDS = ["classic-novel", "modern-novel", "classic-horror"] as const;
export const BOOK_FORMAT_IDS = ["A4", "A5", "14x21cm", "16x23cm"] as const;

export const BOOK_FORMATS = [
  { id: "A4", label: "A4", widthMm: 210, heightMm: 297 },
  { id: "A5", label: "A5", widthMm: 148, heightMm: 210 },
  { id: "14x21cm", label: "14 × 21 cm", widthMm: 140, heightMm: 210 },
  { id: "16x23cm", label: "16 × 23 cm", widthMm: 160, heightMm: 230 },
] as const;

export const TemplateIdSchema = z.enum(BOOK_TEMPLATE_IDS);
export const BookFormatIdSchema = z.enum(BOOK_FORMAT_IDS);

export const PrintMarginsSchema = z.object({
  top: z.number().finite().min(8).max(40),
  right: z.number().finite().min(8).max(40),
  bottom: z.number().finite().min(8).max(40),
  left: z.number().finite().min(8).max(40),
}).strict();

const FontFamilySchema = z.string().min(1).max(100).regex(/^[A-Za-z0-9 ,"'-]+$/);
const HeadingStyleSchema = z.object({
  family: z.enum(["inherit", "Cormorant Garamond", "Lora", "Montserrat"]),
  sizePt: z.number().finite().min(9).max(36),
  weight: z.union([z.literal(400), z.literal(600), z.literal(700)]),
  case: z.enum(["none", "uppercase"]),
  trackingEm: z.number().finite().min(-0.1).max(0.2),
  alignment: z.enum(["inherit", "left", "center", "right"]),
  spaceBeforeEm: z.number().finite().min(0).max(4),
  spaceAfterEm: z.number().finite().min(0).max(4),
  color: z.union([z.literal("inherit"), z.string().regex(/^#[0-9a-fA-F]{6}$/)]),
}).strict();
const HeadingManifestSchema = z.object({ h1: HeadingStyleSchema, h2: HeadingStyleSchema, h3: HeadingStyleSchema }).strict();
const ElementStyleSchema = z.object({
  dropCap: z.object({ enabled: z.boolean() }).strict(),
  sceneBreak: z.object({ symbol: z.enum(["asterisks-3", "asterisk", "em-dash", "rule"]), spacingEm: z.number().finite().min(0).max(4), trackingEm: z.number().finite().min(-0.1).max(1), color: z.union([z.literal("inherit"), z.string().regex(/^#[0-9a-fA-F]{6}$/)]) }).strict(),
  footnote: z.object({ sizeEm: z.number().finite().min(0.75).max(1), family: z.enum(["inherit", "Cormorant Garamond", "Lora", "Montserrat"]), lineHeight: z.number().finite().min(1.2).max(2.2), color: z.union([z.literal("inherit"), z.string().regex(/^#[0-9a-fA-F]{6}$/)]), border: z.enum(["none", "top-rule"]) }).strict(),
}).strict();

export const TemplateManifestSchema = z.object({
  id: TemplateIdSchema,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(300),
  supportedFormats: z.array(BookFormatIdSchema).min(1).refine((formats) => new Set(formats).size === formats.length),
  typography: z.object({
    family: FontFamilySchema,
    sizePt: z.number().finite().min(9).max(16),
    lineHeight: z.number().finite().min(1.2).max(2.2),
    alignment: z.enum(["justify", "left"]),
    indentEm: z.number().finite().min(0).max(3).optional(),
    paragraphSpacingEm: z.number().finite().min(0).max(2).optional(),
    widows: z.number().int().min(1).max(3).optional(),
    orphans: z.number().int().min(1).max(3).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }).strict(),
  headings: HeadingManifestSchema.optional(),
  elements: ElementStyleSchema.optional(),
  defaultMarginsMm: z.record(BookFormatIdSchema, PrintMarginsSchema),
}).strict();

export const BookDesignSelectionSchema = z.object({
  templateId: TemplateIdSchema,
  formatId: BookFormatIdSchema,
}).strict();

export const DEFAULT_BOOK_DESIGN = { templateId: "classic-novel", formatId: "A5" } as const;
export type TemplateManifest = z.infer<typeof TemplateManifestSchema>;
export type BookDesignSelection = z.infer<typeof BookDesignSelectionSchema>;
export type PrintMargins = z.infer<typeof PrintMarginsSchema>;

export function parseTemplateManifest(input: unknown): TemplateManifest {
  const result = TemplateManifestSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.map(({ path, message }) => `${path.join(".") || "manifesto"}: ${message}`).join("; ");
    throw new Error(`Manifesto de template inválido: ${details}`);
  }
  return result.data;
}

type CssInput = { templateId: unknown; formatId: unknown; marginsMm?: unknown };
type CssResult = { success: true; css: string } | { success: false; error: string };

export function buildPrintCss(input: CssInput, manifestInput: unknown, themeCss: string): CssResult {
  let manifest: TemplateManifest;
  try {
    manifest = parseTemplateManifest(manifestInput);
  } catch (error: unknown) {
    return { success: false, error: error instanceof Error ? error.message : "Manifesto de template inválido." };
  }

  const selection = BookDesignSelectionSchema.safeParse({ templateId: input.templateId, formatId: input.formatId });
  if (!selection.success) return { success: false, error: "Template ou formato desconhecido." };
  if (selection.data.templateId !== manifest.id) return { success: false, error: "O manifesto não corresponde ao template selecionado." };
  if (!manifest.supportedFormats.includes(selection.data.formatId)) return { success: false, error: "Formato incompatível com o template selecionado." };

  const margins = PrintMarginsSchema.safeParse(input.marginsMm ?? manifest.defaultMarginsMm[selection.data.formatId]);
  if (!margins.success) return { success: false, error: "As margens devem ser números entre 8 mm e 40 mm." };

  const format = BOOK_FORMATS.find(({ id }) => id === selection.data.formatId);
  if (!format) return { success: false, error: "Formato físico desconhecido." };
  const { top, right, bottom, left } = margins.data;
  const printRules = `@page { size: ${format.widthMm}mm ${format.heightMm}mm; margin: ${top}mm ${right}mm ${bottom}mm ${left}mm; }\n@page:left { margin-left: ${right}mm; margin-right: ${left}mm; }\n.preview-page { box-sizing: border-box; width: ${format.widthMm}mm; min-height: ${format.heightMm}mm; padding: ${top}mm ${right}mm ${bottom}mm ${left}mm; }`;
  return { success: true, css: `${printRules}\n${themeCss}` };
}
