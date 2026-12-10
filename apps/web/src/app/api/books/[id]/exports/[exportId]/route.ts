import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";

type Context = { params: Promise<{ id: string; exportId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id: bookId, exportId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const job = await prisma.exportJob.findFirst({
    where: { id: exportId, bookId },
    select: { id: true, status: true, createdAt: true, startedAt: true, finishedAt: true, outputSize: true, errorCode: true, errorMessage: true },
  });
  if (!job) return NextResponse.json({ error: "Exportação não encontrada." }, { status: 404 });
  return NextResponse.json({
    ...job,
    errorMessage: job.status === "FAILED" ? job.errorMessage ?? "A exportação não pôde ser concluída." : null,
    downloadUrl: job.status === "SUCCEEDED" ? `/api/books/${encodeURIComponent(bookId)}/exports/${encodeURIComponent(job.id)}/download` : null,
  });
}
