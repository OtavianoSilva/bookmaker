import type { Prisma } from "@/generated/prisma/client";
import { applyBookDesignOverrides, BookDesignOverridesSchema, ResolvedDesignSchema, ResolvedDesignV2Schema, resolveDesign, upgradeResolvedDesignV2, type BookDesignOverrides, type ResolvedDesign } from "@bookmaker/publication-engine";
import type { BookDesignSelection } from "@bookmaker/book-schema";
import { loadTemplateCatalog } from "../templates/catalog";

export class InvalidStoredDesignError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidStoredDesignError";
  }
}

export async function createResolvedBookDesign(selection: BookDesignSelection): Promise<ResolvedDesign> {
  const templates = await loadTemplateCatalog();
  const template = templates.find(({ manifest }) => manifest.id === selection.templateId);
  if (!template) throw new Error("Template desconhecido.");
  return resolveDesign({ ...template, formatId: selection.formatId });
}

export async function readResolvedBookDesign(selection: BookDesignSelection, customOptions: unknown): Promise<ResolvedDesign> {
  if (customOptions && typeof customOptions === "object" && !Array.isArray(customOptions)) {
    const options = customOptions as Record<string, unknown>;
    const overrides = readBookDesignOverrides(customOptions);
    if (options.schemaVersion === 3) {
      const stored = ResolvedDesignSchema.safeParse(options.resolvedDesign);
      if (!stored.success) {
        const details = stored.error.issues.map(({ path, message }) => `${path.join(".") || "resolvedDesign"}: ${message}`).join("; ");
        throw new InvalidStoredDesignError(`O design resolvido v3 está corrompido: ${details}`);
      }
      if (stored.data.templateId !== selection.templateId || stored.data.formatId !== selection.formatId) {
        throw new InvalidStoredDesignError("O design resolvido v3 não corresponde ao template ou formato selecionado.");
      }
      return applyBookDesignOverrides(stored.data, overrides);
    }
    if (options.schemaVersion === 2) {
      const stored = ResolvedDesignV2Schema.safeParse(options.resolvedDesign);
      if (!stored.success) {
        const details = stored.error.issues.map(({ path, message }) => `${path.join(".") || "resolvedDesign"}: ${message}`).join("; ");
        throw new InvalidStoredDesignError(`O design resolvido v2 está corrompido: ${details}`);
      }
      if (stored.data.templateId !== selection.templateId || stored.data.formatId !== selection.formatId) {
        throw new InvalidStoredDesignError("O design resolvido v2 não corresponde ao template ou formato selecionado.");
      }
      return applyBookDesignOverrides(upgradeResolvedDesignV2(stored.data), overrides);
    }
    if (options.schemaVersion === 1) {
      return createResolvedBookDesign(selection);
    }
    if ("schemaVersion" in options) {
      throw new InvalidStoredDesignError(`A versão do design resolvido ${String(options.schemaVersion)} não é suportada.`);
    }
  }
  // Dados sem versão são legado v1: resolve pelo catálogo atual.
  return createResolvedBookDesign(selection);
}

export function resolvedDesignOptions(design: ResolvedDesign, overrides: unknown = {}): Prisma.InputJsonObject {
  const parsedOverrides = BookDesignOverridesSchema.parse(overrides);
  const storedOverrides = Object.keys(parsedOverrides).length ? { book: parsedOverrides } : {};
  return {
    schemaVersion: 3,
    resolvedDesign: JSON.parse(JSON.stringify(design)) as Prisma.InputJsonValue,
    overrides: storedOverrides as Prisma.InputJsonObject,
  };
}

export function preservedResolvedDesignOptions(current: unknown, design: ResolvedDesign, overrides?: unknown): Prisma.InputJsonObject {
  if (overrides !== undefined) {
    const parsedOverrides = BookDesignOverridesSchema.parse(overrides);
    const existing = current && typeof current === "object" && !Array.isArray(current) ? current as Record<string, unknown> : {};
    const oldOverrides = existing.overrides && typeof existing.overrides === "object" && !Array.isArray(existing.overrides)
      ? existing.overrides as Record<string, unknown>
      : {};
    const retained = Object.fromEntries(Object.entries(oldOverrides).filter(([key]) => key !== "book"));
    const oldBookOverrides = oldOverrides.book && typeof oldOverrides.book === "object" && !Array.isArray(oldOverrides.book)
      ? oldOverrides.book as Record<string, unknown>
      : {};
    const otherBookOverrides = Object.fromEntries(Object.entries(oldBookOverrides).filter(([key]) => key !== "typography" && key !== "headings" && key !== "elements" && key !== "marginsMm"));
    const nextBookOverrides = {
      ...otherBookOverrides,
      ...(Object.keys(parsedOverrides).length ? parsedOverrides : {}),
    };
    const nextOverrides = Object.keys(nextBookOverrides).length ? { ...retained, book: nextBookOverrides } : retained;
    return {
      schemaVersion: 3,
      resolvedDesign: JSON.parse(JSON.stringify(design)) as Prisma.InputJsonValue,
      overrides: JSON.parse(JSON.stringify(nextOverrides)) as Prisma.InputJsonObject,
    };
  }
  if (current && typeof current === "object" && !Array.isArray(current)) {
    const options = current as Record<string, unknown>;
    if (options.schemaVersion === 3 && options.overrides && typeof options.overrides === "object" && !Array.isArray(options.overrides)) {
      return {
        schemaVersion: 3,
        resolvedDesign: JSON.parse(JSON.stringify(design)) as Prisma.InputJsonValue,
        overrides: JSON.parse(JSON.stringify(options.overrides)) as Prisma.InputJsonObject,
      };
    }
  }
  return resolvedDesignOptions(design);
}

export function readBookDesignOverrides(customOptions: unknown): BookDesignOverrides {
  if (!customOptions || typeof customOptions !== "object" || Array.isArray(customOptions)) return {};
  const options = customOptions as Record<string, unknown>;
  if (!Object.hasOwn(options, "overrides")) return {};
  const allOverrides = options.overrides;
  if (!allOverrides || typeof allOverrides !== "object" || Array.isArray(allOverrides)) throw new InvalidStoredDesignError("Os overrides tipográficos salvos estão corrompidos.");
  const stored = allOverrides as Record<string, unknown>;
  const book = stored.book && typeof stored.book === "object" && !Array.isArray(stored.book)
    ? stored.book as Record<string, unknown>
    : stored;
  const parsed = BookDesignOverridesSchema.safeParse({
    ...(Object.hasOwn(book, "typography") ? { typography: book.typography } : {}),
    ...(Object.hasOwn(book, "headings") ? { headings: book.headings } : {}),
    ...(Object.hasOwn(book, "elements") ? { elements: book.elements } : {}),
    ...(Object.hasOwn(book, "marginsMm") ? { marginsMm: book.marginsMm } : {}),
  });
  if (!parsed.success) throw new InvalidStoredDesignError("Os overrides tipográficos salvos estão corrompidos.");
  return parsed.data;
}
