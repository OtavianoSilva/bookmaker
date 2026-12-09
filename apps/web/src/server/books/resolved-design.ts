import type { Prisma } from "@/generated/prisma/client";
import { resolveDesign, type ResolvedDesign } from "@bookmaker/publication-engine";
import type { BookDesignSelection } from "@bookmaker/book-schema";
import { loadTemplateCatalog } from "../templates/catalog";

export async function createResolvedBookDesign(selection: BookDesignSelection): Promise<ResolvedDesign> {
  const templates = await loadTemplateCatalog();
  const template = templates.find(({ manifest }) => manifest.id === selection.templateId);
  if (!template) throw new Error("Template desconhecido.");
  return resolveDesign({ ...template, formatId: selection.formatId });
}

export function resolvedDesignOptions(design: ResolvedDesign): Prisma.InputJsonObject {
  return {
    schemaVersion: design.schemaVersion,
    resolvedDesign: JSON.parse(JSON.stringify(design)) as Prisma.InputJsonValue,
  };
}
