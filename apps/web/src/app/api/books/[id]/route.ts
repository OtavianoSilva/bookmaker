import { NextResponse } from "next/server";
import { BookInputSchema } from "@bookmaker/book-schema";
import { validateBookDocument } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };
async function localOwnerId() {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  return owner?.id;
}

export async function GET(_request: Request, { params }: Context) {
  const [{ id }, ownerId] = await Promise.all([params, localOwnerId()]);
  if (!ownerId) return NextResponse.json({ error: "Usuário local não encontrado." }, { status: 503 });
  const book = await prisma.book.findFirst({ where: { id, ownerId }, include: { sections: { orderBy: { position: "asc" } }, design: true } });
  return book ? NextResponse.json({ ...book, sections: book.sections.map((section) => ({ ...section, content: validateBookDocument(section.content, "tolerant").data })) }) : NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Context) {
  const [{ id }, ownerId] = await Promise.all([params, localOwnerId()]);
  if (!ownerId) return NextResponse.json({ error: "Usuário local não encontrado." }, { status: 503 });
  const parsed = BookInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira os dados do livro." }, { status: 400 });
  const existing = await prisma.book.findFirst({ where: { id, ownerId }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  return NextResponse.json(await prisma.book.update({ where: { id }, data: parsed.data }));
}

export async function DELETE(_request: Request, { params }: Context) {
  const [{ id }, ownerId] = await Promise.all([params, localOwnerId()]);
  if (!ownerId) return NextResponse.json({ error: "Usuário local não encontrado." }, { status: 503 });
  const result = await prisma.book.deleteMany({ where: { id, ownerId } });
  return result.count ? new Response(null, { status: 204 }) : NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
}
