import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Context = { params: Promise<{ id: string }> };

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  if (!await ownedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const versions = await prisma.manuscriptSnapshot.findMany({ where: { bookId: id }, orderBy: { revision: "desc" }, take: 50, select: { id: true, revision: true, createdAt: true, content: true } });
  return NextResponse.json(versions);
}

export async function POST(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body = await request.json().catch(() => null) as { snapshotId?: unknown; archive?: { sectionId?: unknown; content?: unknown } } | null;
  if (typeof body?.archive?.sectionId === "string" && body.archive.content && typeof body.archive.content === "object") {
    const sections = await prisma.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
    if (!sections.some(({ id }) => id === body.archive?.sectionId)) return NextResponse.json({ error: "Seção não encontrada." }, { status: 404 });
    const latest = await prisma.manuscriptSnapshot.aggregate({ where: { bookId }, _max: { revision: true } });
    const snapshotContent = sections.map((section) => ({ id: section.id, type: section.type, title: section.title, position: section.position, content: section.id === body.archive?.sectionId ? body.archive.content : section.content }));
    const archived = await prisma.manuscriptSnapshot.create({ data: { bookId, revision: (latest._max.revision ?? 0) + 1, content: snapshotContent as unknown as Prisma.InputJsonValue } });
    return NextResponse.json({ id: archived.id, revision: archived.revision, createdAt: archived.createdAt, content: archived.content }, { status: 201 });
  }
  if (typeof body?.snapshotId !== "string") return NextResponse.json({ error: "Versão inválida." }, { status: 400 });
  try {
    await prisma.$transaction(async (tx) => {
      const snapshot = await tx.manuscriptSnapshot.findFirst({ where: { id: body.snapshotId as string, bookId } });
      if (!snapshot || !Array.isArray(snapshot.content)) throw new Error("VERSION_NOT_FOUND");
      const previous = snapshot.content as Array<{ id: string; type: string; title: string; position: number; content: Prisma.InputJsonValue }>;
      const current = await tx.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
      if (current.length !== previous.length || current.some((section) => !previous.some((item) => item.id === section.id && item.type === section.type && item.title === section.title && item.position === section.position))) throw new Error("STRUCTURE_CHANGED");
      const revision = await tx.manuscriptSnapshot.aggregate({ where: { bookId }, _max: { revision: true } });
      await tx.manuscriptSnapshot.create({ data: { bookId, revision: (revision._max.revision ?? 0) + 1, content: current.map((item) => ({ id: item.id, type: item.type, title: item.title, position: item.position, content: item.content })) as unknown as Prisma.InputJsonValue } });
      const restored = [];
      for (const item of previous) {
        restored.push(await tx.bookSection.update({ where: { id: item.id, bookId }, data: { content: item.content, revision: { increment: 1 } } }));
      }
      await tx.book.update({ where: { id: bookId }, data: { updatedAt: new Date() } });
    }, { isolationLevel: "Serializable" });
    const sections = await prisma.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
    return NextResponse.json({ ok: true, sections });
  } catch (error) {
    const message = error instanceof Error && error.message === "STRUCTURE_CHANGED" ? "A estrutura do livro mudou desde essa versão. Não foi possível recuperá-la." : "Versão não encontrada ou recuperação indisponível.";
    return NextResponse.json({ error: message }, { status: error instanceof Error && error.message === "STRUCTURE_CHANGED" ? 409 : 404 });
  }
}
