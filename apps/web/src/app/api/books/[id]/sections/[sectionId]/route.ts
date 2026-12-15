import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSnapshot, lockBookForSnapshotWrites } from "@/server/books/snapshot-store";
import { requireOwnedBook } from "@/server/books/access";
import { isPrismaSnapshotRevisionConflict, isPrismaWriteConflict } from "@/server/books/prisma-errors";

type Context = { params: Promise<{ id: string; sectionId: string }> };
const SectionUpdateSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();

export async function PATCH(request: Request, { params }: Context) {
  const { id, sectionId } = await params;
  if (!await requireOwnedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const body = await request.json().catch(() => null);
  const parsed = SectionUpdateSchema.safeParse(body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    return NextResponse.json({ error: "Confira os dados da seção." }, { status: 400 });
  }

  const result = await prisma.$transaction(async (tx) => {
    await lockBookForSnapshotWrites(tx, id);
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
  if (!await requireOwnedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  let removed: boolean | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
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
      break;
    } catch (error) {
      const retryable = isPrismaWriteConflict(error) || isPrismaSnapshotRevisionConflict(error);
      if (!retryable) {
        const message = error instanceof Error ? error.message : "erro inesperado";
        return NextResponse.json({ error: `Não foi possível excluir a seção com segurança: ${message}` }, { status: 500 });
      }
      if (attempt === 2) {
        return NextResponse.json({ error: "A exclusão está concorrida. Atualize o livro e tente novamente." }, { status: 503 });
      }
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }

  return removed
    ? new Response(null, { status: 204 })
    : NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
}
