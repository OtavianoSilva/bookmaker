import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { enqueueBookExport, ExportServiceError } from "@/server/exports/export-service";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 50)));
  if (!Number.isInteger(page) || !Number.isInteger(pageSize)) return NextResponse.json({ error: "Paginação inválida." }, { status: 400 });

  const jobs = await prisma.exportJob.findMany({
    where: { bookId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: { id: true, status: true, createdAt: true, startedAt: true, finishedAt: true, outputSize: true, errorCode: true, errorMessage: true },
  });
  return NextResponse.json(jobs.map((job) => ({
    ...job,
    errorMessage: job.status === "FAILED" ? job.errorMessage ?? "A exportação não pôde ser concluída." : null,
    downloadUrl: job.status === "SUCCEEDED" ? `/api/books/${encodeURIComponent(bookId)}/exports/${encodeURIComponent(job.id)}/download` : null,
  })));
}

export async function POST(_request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  try {
    const job = await enqueueBookExport(bookId);
    return NextResponse.json(job, { status: 202 });
  } catch (error) {
    if (error instanceof ExportServiceError) {
      const status = error.code === "BOOK_NOT_FOUND" ? 404 : error.code === "QUEUE_FULL" ? 429 : ["INVALID_DOCUMENT", "INVALID_DESIGN"].includes(error.code) ? 422 : 500;
      return NextResponse.json({ error: status === 500 ? "Não foi possível solicitar a exportação." : error.message }, { status });
    }
    return NextResponse.json({ error: "Não foi possível solicitar a exportação." }, { status: 500 });
  }
}
