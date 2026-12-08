import { NextResponse } from "next/server";
import { BookDocumentSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Context = { params: Promise<{ id: string }> };

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body = await request.json().catch(() => null) as { sectionId?: unknown; content?: unknown } | null;
  if (typeof body?.sectionId !== "string") return NextResponse.json({ error: "Seção inválida." }, { status: 400 });
  const parsed = BookDocumentSchema.safeParse(body.content);
  if (!parsed.success) return NextResponse.json({ error: "Documento editorial inválido." }, { status: 400 });

  try {
    const savedAt = await prisma.$transaction(async (tx) => {
      const section = await tx.bookSection.findFirst({ where: { id: body.sectionId as string, bookId } });
      if (!section) throw new Error("SECTION_NOT_FOUND");
      if (JSON.stringify(section.content) === JSON.stringify(parsed.data)) return section.updatedAt;
      const sections = await tx.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
      const revision = await tx.manuscriptSnapshot.aggregate({ where: { bookId }, _max: { revision: true } });
      await tx.manuscriptSnapshot.create({ data: {
        bookId,
        revision: (revision._max.revision ?? 0) + 1,
        content: sections.map((item) => ({ id: item.id, type: item.type, title: item.title, position: item.position, content: item.content })) as unknown as Prisma.InputJsonValue,
      } });
      const updated = await tx.bookSection.update({ where: { id: section.id }, data: { content: parsed.data as unknown as Prisma.InputJsonValue } });
      await tx.book.update({ where: { id: bookId }, data: { updatedAt: new Date() } });
      return updated.updatedAt;
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ savedAt });
  } catch (error) {
    if (error instanceof Error && error.message === "SECTION_NOT_FOUND") return NextResponse.json({ error: "Elemento editorial não encontrado." }, { status: 404 });
    return NextResponse.json({ error: "Não foi possível salvar o manuscrito. O rascunho local foi preservado." }, { status: 503 });
  }
}
