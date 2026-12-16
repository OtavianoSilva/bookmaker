import { NextResponse } from "next/server";
import { BookDesignSelectionSchema, DEFAULT_BOOK_DESIGN } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { createResolvedBookDesign, preservedResolvedDesignOptions } from "@/server/books/resolved-design";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const book = await requireOwnedBook(id);
  if (!book) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const design = await prisma.bookDesign.findUnique({ where: { bookId: id }, select: { themeId: true, trimSize: true } });
  if (!design) return NextResponse.json(DEFAULT_BOOK_DESIGN);
  const parsed = BookDesignSelectionSchema.safeParse({ templateId: design.themeId, formatId: design.trimSize });
  if (!parsed.success) return NextResponse.json({ error: "O design salvo para este livro contém um template ou formato inválido." }, { status: 500 });
  return NextResponse.json(parsed.data);
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  const book = await requireOwnedBook(id);
  if (!book) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const parsed = BookDesignSelectionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Escolha um template e um formato disponíveis." }, { status: 400 });
  const resolvedDesign = await createResolvedBookDesign(parsed.data);
  const current = await prisma.bookDesign.findUnique({ where: { bookId: id }, select: { customOptions: true } });
  const design = await prisma.bookDesign.upsert({
    where: { bookId: id },
    create: { bookId: id, themeId: parsed.data.templateId, trimSize: parsed.data.formatId, customOptions: preservedResolvedDesignOptions(null, resolvedDesign) },
    update: { themeId: parsed.data.templateId, trimSize: parsed.data.formatId, customOptions: preservedResolvedDesignOptions(current?.customOptions, resolvedDesign) },
    select: { themeId: true, trimSize: true },
  });
  return NextResponse.json({ templateId: design.themeId, formatId: design.trimSize });
}
