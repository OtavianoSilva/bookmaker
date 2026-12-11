import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBook } from "@/server/books/access";
import { createPreviewPocSession, previewPocEnabled } from "@/server/preview-poc-6a";

const InputSchema = z.object({
  bookId: z.string().trim().min(1).max(128),
  templateId: z.enum(["classic-novel", "classic-horror"]),
  formatId: z.enum(["A4", "A5"]),
}).strict();

export async function POST(request: Request) {
  if (!previewPocEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "Origin inválida." }, { status: 403 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "JSON inválido." }, { status: 400 }); }
  const parsed = InputSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Cenário inválido." }, { status: 400 });
  try {
    if (!await requireOwnedBook(parsed.data.bookId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const session = await createPreviewPocSession(parsed.data);
    return NextResponse.json(session, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível criar o documento da POC.";
    const status = message === "Livro não encontrado." ? 404 : 400;
    return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
