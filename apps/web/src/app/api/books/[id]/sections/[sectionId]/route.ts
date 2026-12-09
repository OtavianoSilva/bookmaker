import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSnapshot } from "@/server/books/snapshot-store";

type Context = { params: Promise<{ id: string; sectionId: string }> };
const SectionUpdateSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();

async function isOwned(bookId: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  return owner ? Boolean(await prisma.book.findFirst({ where: { id: bookId, ownerId: owner.id }, select: { id: true } })) : false;
}

export async function PATCH(request: Request, { params }: Context) {
  const { id, sectionId } = await params;
  if (!await isOwned(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const body = await request.json().catch(() => null);
  const parsed = SectionUpdateSchema.safeParse(body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    return NextResponse.json({ error: "Confira os dados da seção." }, { status: 400 });
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.bookSection.updateMany({ where: { id: sectionId, bookId: id }, data: { ...parsed.data, revision: { increment: 1 } } });
    if (updated.count) await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
    const section = updated.count ? await tx.bookSection.findFirst({ where: { id: sectionId, bookId: id }, select: { revision: true } }) : null;
    return { count: updated.count, revision: section?.revision };
  });
  return result.count
    ? NextResponse.json({ ok: true, revision: result.revision })
    : NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id, sectionId } = await params;
  if (!await isOwned(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  let removed: boolean;
  try {
    removed = await prisma.$transaction(async (tx) => {
      const target = await tx.bookSection.findFirst({ where: { id: sectionId, bookId: id }, select: { id: true } });
      if (!target) return false;
      await createSnapshot(tx, id, "PRE_DELETE");
      await tx.bookSection.delete({ where: { id: sectionId } });

      const remaining = await tx.bookSection.findMany({ where: { bookId: id }, orderBy: { position: "asc" } });
      if (remaining.length) {
        const temporaryStart = Math.max(...remaining.map(({ position }) => position)) + 1;
        for (const [index, section] of remaining.entries()) {
          await tx.bookSection.update({ where: { id: section.id }, data: { position: temporaryStart + index } });
        }
        for (const [position, section] of remaining.entries()) {
          await tx.bookSection.update({ where: { id: section.id }, data: { position, ...(section.position !== position ? { revision: { increment: 1 } } : {}) } });
        }
      }
    await tx.book.update({ where: { id }, data: { updatedAt: new Date() } });
    return true;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "erro inesperado";
    return NextResponse.json({ error: `Não foi possível excluir a seção com segurança: ${message}` }, { status: 500 });
  }

  return removed
    ? new Response(null, { status: 204 })
    : NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
}
