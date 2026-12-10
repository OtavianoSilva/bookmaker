import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { ExportServiceError, readCompletedExportPdf } from "@/server/exports/export-service";
import { exportContentDisposition } from "@/server/exports/export-filename";

type Context = { params: Promise<{ id: string; exportId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id: bookId, exportId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const job = await prisma.exportJob.findFirst({ where: { id: exportId, bookId }, select: { id: true, status: true } });
  if (!job) return NextResponse.json({ error: "Exportação não encontrada." }, { status: 404 });

  try {
    const pdf = await readCompletedExportPdf(bookId, exportId);
    const book = await prisma.book.findFirst({ where: { id: bookId }, select: { title: true } });
    if (!book) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
    return new Response(new Uint8Array(pdf), { status: 200, headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": exportContentDisposition(book.title),
      "Content-Length": String(pdf.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof ExportServiceError) {
      const status = error.code === "EXPORT_NOT_FOUND" ? 404 : error.code === "EXPORT_NOT_READY" ? 409 : error.code === "EXPORT_FILE_MISSING" ? 410 : 422;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json({ error: "Não foi possível disponibilizar o PDF." }, { status: 500 });
  }
}
