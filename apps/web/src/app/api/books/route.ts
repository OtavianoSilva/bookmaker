import { NextResponse } from "next/server";
import { BookInputSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";

async function getLocalOwner() {
  return prisma.user.findUnique({ where: { email: "autora@bookmaker.local" } });
}

export async function GET() {
  const owner = await getLocalOwner();
  if (!owner) return NextResponse.json({ error: "Usuário local não encontrado." }, { status: 503 });
  const books = await prisma.book.findMany({
    where: { ownerId: owner.id },
    include: { sections: { select: { type: true } } },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json(books);
}

export async function POST(request: Request) {
  const parsed = BookInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira os dados do livro." }, { status: 400 });
  const owner = await getLocalOwner();
  if (!owner) return NextResponse.json({ error: "Usuário local não encontrado. Execute a seed." }, { status: 503 });
  const book = await prisma.book.create({
    data: { ...parsed.data, ownerId: owner.id, design: { create: {} } },
  });
  return NextResponse.json(book, { status: 201 });
}
