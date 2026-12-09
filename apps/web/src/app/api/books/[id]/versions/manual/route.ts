import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSnapshot } from "@/server/books/snapshot-store";

type Context = { params: Promise<{ id: string }> };
const BodySchema = z.object({ label: z.string().trim().max(120).optional() }).strict();

async function ownedBook(id: string) {
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  if (!owner) return null;
  return prisma.book.findFirst({ where: { id, ownerId: owner.id }, select: { id: true } });
}

export async function POST(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await ownedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nome do ponto de restauração inválido." }, { status: 400 });
  try {
    const snapshot = await prisma.$transaction((tx) => createSnapshot(tx, bookId, "MANUAL", { label: parsed.data.label || undefined }), { isolationLevel: "Serializable" });
    return NextResponse.json({ id: snapshot.id, revision: snapshot.revision, createdAt: snapshot.createdAt, kind: snapshot.kind, label: snapshot.label }, { status: 201 });
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : "falha inesperada";
    return NextResponse.json({ error: `Não foi possível criar o ponto de restauração: ${reason}` }, { status: 500 });
  }
}
