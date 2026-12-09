import { readFile } from "node:fs/promises";
import path from "node:path";

const FONT_FILES = new Set(["latin-400-normal.woff2", "latin-400-italic.woff2", "latin-700-normal.woff2", "latin-700-italic.woff2", "latin-ext-400-normal.woff2", "latin-ext-400-italic.woff2", "latin-ext-700-normal.woff2", "latin-ext-700-italic.woff2"]);
const FONT_DIRECTORIES = new Set(["cormorant-garamond", "lora", "montserrat"]);

export async function GET(_request: Request, context: { params: Promise<{ family: string; font: string }> }) {
  const { family, font } = await context.params;
  if (!FONT_DIRECTORIES.has(family) || !FONT_FILES.has(font)) return new Response(null, { status: 404 });
  const fontPath = path.resolve(process.cwd(), "../../templates/fonts", family, font);
  try {
    const data = await readFile(fontPath);
    return new Response(new Uint8Array(data), { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*" } });
  } catch {
    return new Response(null, { status: 404 });
  }
}
