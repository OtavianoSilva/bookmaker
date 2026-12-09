import { NextResponse } from "next/server";
import { z } from "zod";
import { BookDocumentSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Context = { params: Promise<{ id: string }> };
const ArchiveBodySchema = z.object({ sectionId: z.string().min(1), content: z.unknown() });

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

function isRevisionCollision(error: unknown) {
  return error instanceof Error && "code" in error && (error.code === "P2002" || error.code === "P2034");
}

export async function POST(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const parsedBody = ArchiveBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) return NextResponse.json({ error: "Conteúdo arquivado inválido." }, { status: 400 });
  const parsedContent = BookDocumentSchema.safeParse(parsedBody.data.content);
  if (!parsedContent.success) return NextResponse.json({ error: "Documento editorial inválido." }, { status: 400 });

  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const archived = await prisma.$transaction(async (tx) => {
        const sections = await tx.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
        if (!sections.some(({ id }) => id === parsedBody.data.sectionId)) throw new Error("SECTION_NOT_FOUND");
        const latest = await tx.manuscriptSnapshot.aggregate({ where: { bookId }, _max: { revision: true } });
        const snapshotContent = sections.map((section) => ({
          id: section.id, type: section.type, title: section.title, position: section.position,
          content: section.id === parsedBody.data.sectionId ? parsedContent.data : section.content,
        }));
        return tx.manuscriptSnapshot.create({ data: {
          bookId, revision: (latest._max.revision ?? 0) + 1,
          content: snapshotContent as unknown as Prisma.InputJsonValue,
        }, select: { id: true, revision: true, createdAt: true } });
      }, { isolationLevel: "Serializable" });
      return NextResponse.json(archived, { status: 201 });
    } catch (error) {
      if (error instanceof Error && error.message === "SECTION_NOT_FOUND") return NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
      if (!isRevisionCollision(error) || attempt === 7) break;
      await new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
    }
  }
  return NextResponse.json({ error: "Não foi possível arquivar a versão após várias tentativas." }, { status: 503 });
}
