import { NextResponse } from "next/server";
import { BookSectionInputSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Context = { params: Promise<{ id: string; sectionId: string }> };

async function isOwned(bookId: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  return owner ? Boolean(await prisma.book.findFirst({ where: { id: bookId, ownerId: owner.id }, select: { id: true } })) : false;
}

export async function PATCH(request: Request, { params }: Context) {
  const { id, sectionId } = await params;
  if (!await isOwned(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const body = await request.json().catch(() => null);
  const parsed = BookSectionInputSchema.partial().safeParse(body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    return NextResponse.json({ error: "Confira os dados da seção." }, { status: 400 });
  }

  const { content, ...fields } = parsed.data;
  const data = { ...fields, ...(content ? { content: content as unknown as Prisma.InputJsonValue } : {}) };
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.bookSection.updateMany({ where: { id: sectionId, bookId: id }, data });
    if (updated.count) await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
    return updated;
  });
  return result.count
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id, sectionId } = await params;
  if (!await isOwned(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const removed = await prisma.$transaction(async (tx) => {
    const result = await tx.bookSection.deleteMany({ where: { id: sectionId, bookId: id } });
    if (!result.count) return false;

    const remaining = await tx.bookSection.findMany({ where: { bookId: id }, orderBy: { position: "asc" }, select: { id: true } });
    if (remaining.length) {
      const current = await tx.bookSection.findMany({ where: { bookId: id }, select: { position: true } });
      const temporaryStart = Math.max(...current.map(({ position }) => position)) + 1;
      for (const [index, section] of remaining.entries()) {
        await tx.bookSection.update({ where: { id: section.id }, data: { position: temporaryStart + index } });
      }
      for (const [position, section] of remaining.entries()) {
        await tx.bookSection.update({ where: { id: section.id }, data: { position } });
      }
    }
    await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
    return true;
  });

  return removed
    ? new Response(null, { status: 204 })
    : NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
}
