import type { Prisma } from "@/generated/prisma/client";
import { ResolvedDesignSchema, resolveDesign, type ResolvedDesign } from "@bookmaker/publication-engine";
import type { BookDesignSelection } from "@bookmaker/book-schema";
import { loadTemplateCatalog } from "../templates/catalog";

export async function createResolvedBookDesign(selection: BookDesignSelection): Promise<ResolvedDesign> {
  const templates = await loadTemplateCatalog();
  const template = templates.find(({ manifest }) => manifest.id === selection.templateId);
  if (!template) throw new Error("Template desconhecido.");
  return resolveDesign({ ...template, formatId: selection.formatId });
}

export async function readResolvedBookDesign(selection: BookDesignSelection, customOptions: unknown): Promise<ResolvedDesign> {
  if (customOptions && typeof customOptions === "object" && !Array.isArray(customOptions)) {
    const options = customOptions as Record<string, unknown>;
    if (options.schemaVersion === 2) {
      const stored = ResolvedDesignSchema.safeParse(options.resolvedDesign);
      if (stored.success && stored.data.templateId === selection.templateId && stored.data.formatId === selection.formatId) return stored.data;
    }
  }
  // v1 snapshots may contain obsolete theme CSS; resolve from the current catalog in memory.
  return createResolvedBookDesign(selection);
}

export function resolvedDesignOptions(design: ResolvedDesign): Prisma.InputJsonObject {
  return {
    schemaVersion: design.schemaVersion,
    resolvedDesign: JSON.parse(JSON.stringify(design)) as Prisma.InputJsonValue,
  };
}
