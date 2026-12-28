import { NextResponse } from "next/server";
import { BookDesignOverridesSchema, type BookDesignOverrides } from "@bookmaker/publication-engine";
import { BookDesignSelectionSchema, DEFAULT_BOOK_DESIGN } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { createResolvedBookDesign, InvalidStoredDesignError, preservedResolvedDesignOptions, readBookDesignOverrides } from "@/server/books/resolved-design";
import { z } from "zod";

type Context = { params: Promise<{ id: string }> };
const DesignPutSchema = z.object({
  templateId: BookDesignSelectionSchema.shape.templateId.optional(),
  formatId: BookDesignSelectionSchema.shape.formatId.optional(),
  overrides: BookDesignOverridesSchema.optional(),
}).strict();

function mergeOverrides(current: BookDesignOverrides, patch: BookDesignOverrides): BookDesignOverrides {
  if (Object.keys(patch).length === 0) return {};
  const typography = { ...(current.typography ?? {}) } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch.typography ?? {})) {
    if (value === null) delete typography[key];
    else if (value !== undefined) typography[key] = value;
  }
  const headings = { ...(current.headings ?? {}) } as Record<string, Record<string, unknown>>;
  for (const [level, values] of Object.entries(patch.headings ?? {})) {
    const currentLevel = { ...(headings[level] ?? {}) };
    for (const [key, value] of Object.entries(values ?? {})) {
      if (value === null || value === "inherit") delete currentLevel[key];
      else if (value !== undefined) currentLevel[key] = value;
    }
    if (Object.keys(currentLevel).length) headings[level] = currentLevel;
    else delete headings[level];
  }
  const normalizedHeadings = Object.keys(headings).length ? headings : undefined;
  const elements = { ...(current.elements ?? {}) } as Record<string, Record<string, unknown>>;
  for (const [name, values] of Object.entries(patch.elements ?? {})) {
    const currentElement = { ...(elements[name] ?? {}) };
    for (const [key, value] of Object.entries(values ?? {})) {
      if (value === null || value === "inherit") delete currentElement[key];
      else if (value !== undefined) currentElement[key] = value;
    }
    if (Object.keys(currentElement).length) elements[name] = currentElement;
    else delete elements[name];
  }
  const marginsMm = { ...(current.marginsMm ?? {}) } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch.marginsMm ?? {})) {
    if (value === null) delete marginsMm[key];
    else if (value !== undefined) marginsMm[key] = value;
  }
  return {
    ...(Object.keys(typography).length ? { typography } : {}),
    ...(normalizedHeadings ? { headings: normalizedHeadings } : {}),
    ...(Object.keys(elements).length ? { elements } : {}),
    ...(Object.keys(marginsMm).length ? { marginsMm } : {}),
  } as BookDesignOverrides;
}

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const access = await requireOwnedBook(id);
  if (!access) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const book = await prisma.book.findFirst({
    where: { id, ownerId: access.ownerId },
    select: { design: { select: { themeId: true, trimSize: true, customOptions: true } } },
  });
  if (!book) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const selection = BookDesignSelectionSchema.parse({
    templateId: book.design?.themeId ?? DEFAULT_BOOK_DESIGN.templateId,
    formatId: book.design?.trimSize ?? DEFAULT_BOOK_DESIGN.formatId,
  });
  let overrides: BookDesignOverrides;
  try { overrides = readBookDesignOverrides(book.design?.customOptions); }
  catch (error) {
    if (error instanceof InvalidStoredDesignError) return NextResponse.json({ error: error.message }, { status: 500 });
    throw error;
  }
  return NextResponse.json({ ...selection, overrides });
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  const access = await requireOwnedBook(id);
  if (!access) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });

  const parsed = DesignPutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "As configurações de diagramação são inválidas." }, { status: 400 });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const book = await tx.book.findFirst({
        where: { id, ownerId: access.ownerId },
        select: { design: { select: { themeId: true, trimSize: true, customOptions: true } } },
      });
      if (!book) return null;
      const selection = BookDesignSelectionSchema.parse({
        templateId: parsed.data.templateId ?? book.design?.themeId ?? DEFAULT_BOOK_DESIGN.templateId,
        formatId: parsed.data.formatId ?? book.design?.trimSize ?? DEFAULT_BOOK_DESIGN.formatId,
      });
      const currentOverrides = readBookDesignOverrides(book.design?.customOptions);
      const overrides = parsed.data.overrides === undefined
        ? currentOverrides
        : mergeOverrides(currentOverrides, parsed.data.overrides);
      const resolvedDesign = await createResolvedBookDesign(selection);
      const updated = await tx.bookDesign.upsert({
        where: { bookId: id },
        create: { bookId: id, themeId: selection.templateId, trimSize: selection.formatId, customOptions: preservedResolvedDesignOptions(null, resolvedDesign, overrides) },
        update: { themeId: selection.templateId, trimSize: selection.formatId, customOptions: preservedResolvedDesignOptions(book.design?.customOptions, resolvedDesign, overrides) },
        select: { themeId: true, trimSize: true },
      });
      return { templateId: updated.themeId, formatId: updated.trimSize, overrides };
    }, { isolationLevel: "Serializable", timeout: 10_000 });
    if (!result) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar as configurações de diagramação." }, { status: 400 });
  }
}
