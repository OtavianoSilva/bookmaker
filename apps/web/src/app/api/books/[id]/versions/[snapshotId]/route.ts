import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateBookDocument } from "@bookmaker/book-schema";
import { requireOwnedBook } from "@/server/books/access";

type Context = { params: Promise<{ id: string; snapshotId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id: bookId, snapshotId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const snapshot = await prisma.manuscriptSnapshot.findFirst({ where: { id: snapshotId, bookId }, select: { id: true, revision: true, createdAt: true, kind: true, label: true, content: true } });
  if (!snapshot) return NextResponse.json({ error: "Versão não encontrada." }, { status: 404 });
  const content = Array.isArray(snapshot.content) ? snapshot.content.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
    const section = entry as Record<string, unknown>;
    return { ...section, content: validateBookDocument(section.content, "tolerant").data };
  }) : snapshot.content;
  return NextResponse.json({ ...snapshot, content });
}
