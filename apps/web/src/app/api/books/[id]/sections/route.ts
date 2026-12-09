import { NextResponse } from "next/server";
import { BookSectionInputSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Context = { params: Promise<{ id: string }> };
async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!await ownedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const parsed = BookSectionInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira os dados da seção." }, { status: 400 });
  const section = await prisma.$transaction(async (tx) => {
    const last = await tx.bookSection.aggregate({ where: { bookId: id }, _max: { position: true } });
    const created = await tx.bookSection.create({ data: { ...parsed.data, position: (last._max.position ?? -1) + 1, content: parsed.data.content as unknown as Prisma.InputJsonValue, bookId: id } });
    await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
    return created;
  });
  return NextResponse.json(section, { status: 201 });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!await ownedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.order) || body.order.some((value: unknown) => typeof value !== "string")) {
    return NextResponse.json({ error: "A ordem precisa ser uma lista de identificadores." }, { status: 400 });
  }
  const sections = await prisma.bookSection.findMany({ where: { bookId: id }, select: { id: true, position: true } });
  if (sections.length !== body.order.length || new Set(body.order).size !== sections.length || sections.some(({ id }) => !body.order.includes(id))) {
    return NextResponse.json({ error: "A lista precisa conter todas as seções uma única vez." }, { status: 400 });
  }
  await prisma.$transaction(async (tx) => {
    const temporaryStart = Math.max(...sections.map(({ position }) => position)) + 1;
    for (const [index, sectionId] of body.order.entries()) {
      await tx.bookSection.update({ where: { id: sectionId }, data: { position: temporaryStart + index } });
    }
    for (const [position, sectionId] of body.order.entries()) {
      const previous = sections.find(({ id: currentId }) => currentId === sectionId);
      await tx.bookSection.update({ where: { id: sectionId }, data: { position, ...(previous?.position !== position ? { revision: { increment: 1 } } : {}) } });
    }
    await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
  });
  return NextResponse.json({ ok: true });
}
