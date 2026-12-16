import type { Prisma } from "@/generated/prisma/client";
import { ResolvedDesignSchema, ResolvedDesignV2Schema, resolveDesign, upgradeResolvedDesignV2, type ResolvedDesign } from "@bookmaker/publication-engine";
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
    if (options.schemaVersion === 3) {
      const stored = ResolvedDesignSchema.safeParse(options.resolvedDesign);
      if (!stored.success) {
        const details = stored.error.issues.map(({ path, message }) => `${path.join(".") || "resolvedDesign"}: ${message}`).join("; ");
        throw new InvalidStoredDesignError(`O design resolvido v3 está corrompido: ${details}`);
      }
      if (stored.data.templateId !== selection.templateId || stored.data.formatId !== selection.formatId) {
        throw new InvalidStoredDesignError("O design resolvido v3 não corresponde ao template ou formato selecionado.");
      }
      return stored.data;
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
      return upgradeResolvedDesignV2(stored.data);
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
  return {
    schemaVersion: 3,
    resolvedDesign: JSON.parse(JSON.stringify(design)) as Prisma.InputJsonValue,
    overrides: overrides && typeof overrides === "object" && !Array.isArray(overrides)
      ? JSON.parse(JSON.stringify(overrides)) as Prisma.InputJsonObject
      : {},
  };
}

export function preservedResolvedDesignOptions(current: unknown, design: ResolvedDesign): Prisma.InputJsonObject {
  if (current && typeof current === "object" && !Array.isArray(current)) {
    const options = current as Record<string, unknown>;
    if (options.schemaVersion === 3 && options.overrides && typeof options.overrides === "object" && !Array.isArray(options.overrides)) {
      return resolvedDesignOptions(design, options.overrides);
    }
  }
  return resolvedDesignOptions(design);
}
