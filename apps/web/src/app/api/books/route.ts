import { NextResponse } from "next/server";
import { BookInputSchema } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/server/books/access";
import { createResolvedBookDesign, resolvedDesignOptions } from "@/server/books/resolved-design";
import { DEFAULT_BOOK_DESIGN } from "@bookmaker/book-schema";

export async function GET() {
  const owner = await getCurrentUser();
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
  const owner = await getCurrentUser();
  if (!owner) return NextResponse.json({ error: "Usuário local não encontrado. Execute a seed." }, { status: 503 });
  const resolvedDesign = await createResolvedBookDesign(DEFAULT_BOOK_DESIGN);
  const book = await prisma.book.create({
    data: { ...parsed.data, ownerId: owner.id, design: { create: { customOptions: resolvedDesignOptions(resolvedDesign) } } },
  });
  return NextResponse.json(book, { status: 201 });
}
