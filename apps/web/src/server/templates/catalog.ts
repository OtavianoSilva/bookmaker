import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOOK_TEMPLATE_IDS, parseTemplateManifest, type TemplateManifest } from "@bookmaker/book-schema";

export type TemplateAsset = { manifest: TemplateManifest; themeCss: string };

const templatesDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../templates");

async function readTemplate(templateId: (typeof BOOK_TEMPLATE_IDS)[number]): Promise<TemplateAsset> {
  const templateDirectory = path.join(templatesDirectory, templateId);
  const [manifestText, themeCss] = await Promise.all([
    readFile(path.join(templateDirectory, "template.json"), "utf8"),
    readFile(path.join(templateDirectory, "theme.css"), "utf8"),
  ]);
  let manifestInput: unknown;
  try {
    manifestInput = JSON.parse(manifestText);
  } catch (error: unknown) {
    if (error instanceof SyntaxError) throw new Error(`Manifesto de template inválido em ${templateId}/template.json: ${error.message}`, { cause: error });
    throw error;
  }
  const manifest = parseTemplateManifest(manifestInput);
  if (manifest.id !== templateId) throw new Error(`Manifesto de template inválido: o ID em ${templateId}/template.json não corresponde à pasta.`);
  if (!themeCss.trim()) throw new Error(`CSS do template ${templateId} está vazio.`);
  return { manifest, themeCss };
}

export async function loadTemplateCatalog(): Promise<TemplateAsset[]> {
  return Promise.all(BOOK_TEMPLATE_IDS.map(readTemplate));
}
