import { NextResponse } from "next/server";
import { BookSectionInputSchema, validateBookDocument } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requireOwnedBook } from "@/server/books/access";
import { lockBookForSnapshotWrites } from "@/server/books/snapshot-store";

type Context = { params: Promise<{ id: string }> };
function isPositionCollision(error: unknown) { return typeof error === "object" && error !== null && "code" in error && error.code === "P2002"; }
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!await requireOwnedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const parsed = BookSectionInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira os dados da seção." }, { status: 400 });
  const document = validateBookDocument(parsed.data.content);
  if (!document.success) return NextResponse.json({ error: "Documento editorial inválido.", issues: document.issues }, { status: 400 });
  let section;
  try {
    section = await prisma.$transaction(async (tx) => {
      await lockBookForSnapshotWrites(tx, id);
      const last = await tx.bookSection.aggregate({ where: { bookId: id }, _max: { position: true } });
      const created = await tx.bookSection.create({ data: { ...parsed.data, content: document.data as unknown as Prisma.InputJsonValue, position: (last._max.position ?? -1) + 1, bookId: id } });
      await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
      return created;
    });
  } catch (error) {
    if (isPositionCollision(error)) return NextResponse.json({ error: "A posição das seções mudou; atualize a lista e tente novamente." }, { status: 409 });
    throw error;
  }
  return NextResponse.json(section, { status: 201 });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  if (!await requireOwnedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null || !("order" in body) || !Array.isArray(body.order) || !body.order.every((value): value is string => typeof value === "string")) {
    return NextResponse.json({ error: "A ordem precisa ser uma lista de identificadores." }, { status: 400 });
  }
  const order = body.order;
  let validOrder: boolean;
  try {
    validOrder = await prisma.$transaction(async (tx) => {
      await lockBookForSnapshotWrites(tx, id);
      const sections = await tx.bookSection.findMany({ where: { bookId: id }, select: { id: true, position: true } });
      if (sections.length !== order.length || new Set(order).size !== sections.length || sections.some(({ id: sectionId }) => !order.includes(sectionId))) {
        return false;
      }
      const temporaryStart = Math.max(...sections.map(({ position }) => position)) + 1;
      for (const [index, sectionId] of order.entries()) {
        await tx.bookSection.update({ where: { id: sectionId }, data: { position: temporaryStart + index } });
      }
      for (const [position, sectionId] of order.entries()) {
        const previous = sections.find(({ id: currentId }) => currentId === sectionId);
        await tx.bookSection.update({ where: { id: sectionId }, data: { position, ...(previous?.position !== position ? { revision: { increment: 1 } } : {}) } });
      }
      await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
      return true;
    });
  } catch (error) {
    if (isPositionCollision(error)) return NextResponse.json({ error: "A ordem das seções mudou; atualize a lista e tente novamente." }, { status: 409 });
    throw error;
  }
  if (!validOrder) return NextResponse.json({ error: "A lista precisa conter todas as seções uma única vez." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
