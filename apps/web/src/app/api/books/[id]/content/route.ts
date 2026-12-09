import { NextResponse } from "next/server";
import { z } from "zod";
import { BookDocumentSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import { canonicalJson } from "@/server/books/snapshot-policy";
import { createAutoSnapshotIfDue, toInputJsonObject } from "@/server/books/snapshot-store";

type Context = { params: Promise<{ id: string }> };
const SaveBodySchema = z.object({ sectionId: z.string().min(1), revision: z.number().int().nonnegative(), content: z.unknown() });

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

function prismaCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

function isRetryable(error: unknown): boolean {
  return prismaCode(error) === "P2034" || prismaCode(error) === "P2002";
}

async function currentSection(bookId: string, sectionId: string) {
  return prisma.bookSection.findFirst({ where: { id: sectionId, bookId }, select: { revision: true, content: true } });
}

export async function PATCH(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body = SaveBodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Seção ou revisão inválida." }, { status: 400 });
  const parsed = BookDocumentSchema.safeParse(body.data.content);
  if (!parsed.success) return NextResponse.json({ error: "Documento editorial inválido." }, { status: 400 });

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const now = new Date();
      const result = await prisma.$transaction(async (tx) => {
        await tx.book.update({ where: { id: bookId }, data: { updatedAt: now } });
        const section = await tx.bookSection.findFirst({ where: { id: body.data.sectionId, bookId } });
        if (!section) throw new Error("SECTION_NOT_FOUND");
        if (section.revision !== body.data.revision) throw new Error("REVISION_CONFLICT");
        if (canonicalJson(section.content) === canonicalJson(parsed.data)) return { savedAt: section.updatedAt, revision: section.revision };

        await createAutoSnapshotIfDue(tx, bookId, now);
        const updated = await tx.bookSection.updateMany({
          where: { id: section.id, bookId, revision: section.revision },
          data: { content: toInputJsonObject(parsed.data), revision: { increment: 1 } },
        });
        if (!updated.count) throw new Error("REVISION_CONFLICT");
        return { savedAt: now, revision: section.revision + 1 };
      }, { isolationLevel: "ReadCommitted" });
      return NextResponse.json(result);
    } catch (error) {
      if (error instanceof Error && error.message === "SECTION_NOT_FOUND") return NextResponse.json({ error: "Elemento editorial não encontrado." }, { status: 404 });
      if (error instanceof Error && error.message === "REVISION_CONFLICT") {
        const current = await currentSection(bookId, body.data.sectionId);
        return NextResponse.json({ error: "O manuscrito mudou em outra gravação.", current }, { status: 409 });
      }
      if (isRetryable(error) && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
        const current = await currentSection(bookId, body.data.sectionId);
        if (current && current.revision !== body.data.revision) {
          return NextResponse.json({ error: "O manuscrito mudou em outra gravação.", current }, { status: 409 });
        }
        continue;
      }
      if (isRetryable(error)) {
        const current = await currentSection(bookId, body.data.sectionId);
        if (current && current.revision !== body.data.revision) {
          return NextResponse.json({ error: "O manuscrito mudou em outra gravação.", current }, { status: 409 });
        }
      }
      return NextResponse.json({ error: "Não foi possível salvar o manuscrito. O rascunho local foi preservado." }, { status: 500 });
    }
  }

  const current = await currentSection(bookId, body.data.sectionId);
  if (current && current.revision !== body.data.revision) return NextResponse.json({ error: "O manuscrito mudou em outra gravação.", current }, { status: 409 });
  return NextResponse.json({ error: "Não foi possível salvar o manuscrito. O rascunho local foi preservado." }, { status: 500 });
}
