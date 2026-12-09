import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string; snapshotId: string }> };

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

export async function GET(_request: Request, { params }: Context) {
  const { id: bookId, snapshotId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const snapshot = await prisma.manuscriptSnapshot.findFirst({ where: { id: snapshotId, bookId }, select: { id: true, revision: true, createdAt: true, kind: true, label: true, content: true } });
  if (!snapshot) return NextResponse.json({ error: "Versão não encontrada." }, { status: 404 });
  return NextResponse.json(snapshot);
}
