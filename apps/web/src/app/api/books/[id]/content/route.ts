import { NextResponse } from "next/server";
import { z } from "zod";
import { BookDocumentSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Context = { params: Promise<{ id: string }> };
const SaveBodySchema = z.object({ sectionId: z.string().min(1), revision: z.number().int().nonnegative(), content: z.unknown() });

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body = SaveBodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Seção ou revisão inválida." }, { status: 400 });
  }
  const parsed = BookDocumentSchema.safeParse(body.data.content);
  if (!parsed.success) return NextResponse.json({ error: "Documento editorial inválido." }, { status: 400 });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const section = await tx.bookSection.findFirst({ where: { id: body.data.sectionId, bookId } });
      if (!section) throw new Error("SECTION_NOT_FOUND");
      if (section.revision !== body.data.revision) throw new Error("REVISION_CONFLICT");
      if (JSON.stringify(section.content) === JSON.stringify(parsed.data)) return { savedAt: section.updatedAt, revision: section.revision };

      const sections = await tx.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
      const snapshotRevision = await tx.manuscriptSnapshot.aggregate({ where: { bookId }, _max: { revision: true } });
      await tx.manuscriptSnapshot.create({ data: {
        bookId,
        revision: (snapshotRevision._max.revision ?? 0) + 1,
        content: sections.map((item) => ({ id: item.id, type: item.type, title: item.title, position: item.position, content: item.content })) as unknown as Prisma.InputJsonValue,
      } });
      const updated = await tx.bookSection.updateMany({
        where: { id: section.id, bookId, revision: section.revision },
        data: { content: parsed.data as unknown as Prisma.InputJsonValue, revision: { increment: 1 } },
      });
      if (!updated.count) throw new Error("REVISION_CONFLICT");
      const savedAt = new Date();
      await tx.book.update({ where: { id: bookId }, data: { updatedAt: savedAt } });
      return { savedAt, revision: section.revision + 1 };
    }, { isolationLevel: "Serializable" });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "SECTION_NOT_FOUND") return NextResponse.json({ error: "Elemento editorial não encontrado." }, { status: 404 });
    if (error instanceof Error && error.message === "REVISION_CONFLICT") {
      const current = await prisma.bookSection.findFirst({ where: { id: body.data.sectionId, bookId }, select: { revision: true, content: true } });
      return NextResponse.json({ error: "O manuscrito mudou em outra gravação.", current }, { status: 409 });
    }
    return NextResponse.json({ error: "Não foi possível salvar o manuscrito. O rascunho local foi preservado." }, { status: 503 });
  }
}
