import { NextResponse } from "next/server";
import { BookInputSchema } from "@bookmaker/book-schema";
import { validateBookDocument } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { removeExportFileKeys } from "@/server/exports/export-service";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const access = await requireOwnedBook(id);
  if (!access) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const book = await prisma.book.findFirst({ where: { id, ownerId: access.ownerId }, include: { sections: { orderBy: { position: "asc" } }, design: true } });
  return book ? NextResponse.json({ ...book, sections: book.sections.map((section) => ({ ...section, content: validateBookDocument(section.content, "tolerant").data })) }) : NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const access = await requireOwnedBook(id);
  if (!access) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const parsed = BookInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira os dados do livro." }, { status: 400 });
  const existing = await prisma.book.findFirst({ where: { id, ownerId: access.ownerId }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  return NextResponse.json(await prisma.book.update({ where: { id }, data: parsed.data }));
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const access = await requireOwnedBook(id);
  if (!access) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const exports = await prisma.exportJob.findMany({ where: { bookId: id }, select: { packageKey: true, outputKey: true } });
  const result = await prisma.book.deleteMany({ where: { id, ownerId: access.ownerId } });
  if (!result.count) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  await removeExportFileKeys(exports.flatMap((job) => [job.packageKey, job.outputKey].filter((key): key is string => Boolean(key))));
  return new Response(null, { status: 204 });
}
