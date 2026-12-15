import { NextResponse } from "next/server";
import { z } from "zod";
import { BookSectionInputSchema, validateBookDocument } from "@bookmaker/book-schema";
import { prisma } from "@/lib/prisma";
import { canonicalJson } from "@/server/books/snapshot-policy";
import { createSnapshot, lockBookForSnapshotWrites, toInputJsonObject } from "@/server/books/snapshot-store";
import type { Prisma } from "@/generated/prisma/client";
import type { SectionType } from "@/generated/prisma/enums";
import { requireOwnedBook } from "@/server/books/access";
import { isPrismaSnapshotRevisionConflict, isPrismaWriteConflict } from "@/server/books/prisma-errors";

type Context = { params: Promise<{ id: string }> };
type RestorableSection = { id: string; type: SectionType; title: string; position: number; content: Prisma.InputJsonValue };
type PlannedSection = RestorableSection & { current: { id: string; type: SectionType; title: string; position: number; revision: number; content: Prisma.JsonValue } | null; fallbackPosition: number };
const RestoreBodySchema = z.object({ snapshotId: z.string().min(1), sectionId: z.string().min(1).optional() }).strict();

function decodeSnapshot(value: Prisma.JsonValue, normalizationChanges: Array<{ sectionId: string; issues: unknown[]; changes: unknown[] }>): RestorableSection[] | null {
  if (!Array.isArray(value)) return null;
  const sections: RestorableSection[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return null;
    const id = item.id;
    const parsed = BookSectionInputSchema.safeParse({ type: item.type, title: item.title, position: item.position, content: item.content });
    if (typeof id !== "string" || !parsed.success) return null;
    const document = validateBookDocument(parsed.data.content, "tolerant");
    normalizationChanges.push({ sectionId: id, issues: document.issues, changes: document.changes ?? [] });
    sections.push({ id, ...parsed.data, content: toInputJsonObject(document.data) });
  }
  return new Set(sections.map(({ id }) => id)).size === sections.length ? sections : null;
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!await requireOwnedBook(id)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const validKind = z.enum(["AUTO", "MANUAL", "PRE_DELETE", "PRE_RESTORE", "CONFLICT"]).safeParse(kind);
  if (kind !== null && !validKind.success) return NextResponse.json({ error: "Filtro de tipo inválido." }, { status: 400 });
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 50)));
  if (!Number.isInteger(page) || !Number.isInteger(pageSize)) return NextResponse.json({ error: "Paginação inválida." }, { status: 400 });
  const versions = await prisma.manuscriptSnapshot.findMany({
    where: { bookId: id, ...(kind ? { kind: validKind.data } : {}) },
    orderBy: [{ revision: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: { id: true, revision: true, createdAt: true, kind: true, label: true },
  });
  return NextResponse.json(versions);
}

export async function POST(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const body = RestoreBodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Versão ou seção inválida." }, { status: 400 });

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const restoredSections = await prisma.$transaction(async (tx) => {
        await lockBookForSnapshotWrites(tx, bookId);
        const snapshot = await tx.manuscriptSnapshot.findFirst({ where: { id: body.data.snapshotId, bookId } });
        if (!snapshot) throw new Error("VERSION_NOT_FOUND");
        const normalizationChanges: Array<{ sectionId: string; issues: unknown[]; changes: unknown[] }> = [];
        const previous = decodeSnapshot(snapshot.content, normalizationChanges);
        if (!previous) throw new Error("SNAPSHOT_CONTENT_INVALID");
        const current = await tx.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } });
        const currentById = new Map(current.map((section) => [section.id, section]));
        const selected = body.data.sectionId ? previous.filter(({ id }) => id === body.data.sectionId) : previous;
        if (body.data.sectionId && selected.length === 0) throw new Error("SECTION_NOT_IN_VERSION");
        const selectedById = new Map(selected.map((section) => [section.id, section]));

        const desired: PlannedSection[] = body.data.sectionId
            ? [...current.map((section, index) => {
              const replacement = selectedById.get(section.id);
              return replacement ? { ...replacement, current: section, fallbackPosition: replacement.position * 2 } : {
                id: section.id, type: section.type, title: section.title, content: toInputJsonObject(section.content),
                position: section.position, current: section, fallbackPosition: index * 2 + 1,
              };
            }), ...selected.filter(({ id }) => !currentById.has(id)).map((section) => ({ ...section, current: null, fallbackPosition: section.position * 2 }))]
            : [...previous.map((section) => ({ ...section, current: currentById.get(section.id) ?? null, fallbackPosition: section.position })),
              ...current.filter(({ id }) => !selectedById.has(id)).map((section) => ({
                id: section.id, type: section.type, title: section.title, content: toInputJsonObject(section.content),
                position: section.position, current: section, fallbackPosition: previous.length + section.position,
              }))];

        desired.sort((left, right) => left.fallbackPosition - right.fallbackPosition || left.id.localeCompare(right.id));
        await createSnapshot(tx, bookId, "PRE_RESTORE");
        const maxPosition = Math.max(-1, ...current.map(({ position }) => position));
        for (const [index, section] of current.entries()) {
          await tx.bookSection.update({ where: { id: section.id }, data: { position: maxPosition + index + 1 } });
        }

        for (const [index, target] of desired.entries()) {
          if (target.current) continue;
          await tx.bookSection.create({ data: {
            id: target.id, bookId, type: target.type, title: target.title,
            position: maxPosition + current.length + index + 1, content: target.content, revision: 1,
          } });
        }

        for (const [position, target] of desired.entries()) {
          const original = target.current;
          if (!original) {
            await tx.bookSection.update({ where: { id: target.id }, data: { position } });
            continue;
          }
          const changed = original.type !== target.type || original.title !== target.title || original.position !== position || canonicalJson(original.content) !== canonicalJson(target.content);
          await tx.bookSection.update({ where: { id: original.id }, data: {
            type: target.type,
            title: target.title,
            position,
            content: target.content,
            ...(changed ? { revision: { increment: 1 } } : {}),
          } });
        }
        await tx.book.update({ where: { id: bookId }, data: { updatedAt: new Date() } });
        return { sections: await tx.bookSection.findMany({ where: { bookId }, orderBy: { position: "asc" } }), normalizationChanges };
      }, { isolationLevel: "Serializable" });
      return NextResponse.json({ ok: true, sections: restoredSections.sections, normalizationChanges: restoredSections.normalizationChanges });
    } catch (error) {
      if (error instanceof Error && error.message === "VERSION_NOT_FOUND") return NextResponse.json({ error: "Versão não encontrada." }, { status: 404 });
      if (error instanceof Error && error.message === "SECTION_NOT_IN_VERSION") return NextResponse.json({ error: "A seção não existe nesta versão." }, { status: 400 });
      if (error instanceof Error && error.message === "SNAPSHOT_CONTENT_INVALID") return NextResponse.json({ error: "O conteúdo desta versão está inválido e não pode ser restaurado." }, { status: 500 });
      const retryable = isPrismaWriteConflict(error) || isPrismaSnapshotRevisionConflict(error);
      if (retryable && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
        continue;
      }
      if (retryable) return NextResponse.json({ error: "A gravação concorrente impediu a restauração. Atualize o histórico e tente novamente." }, { status: 409 });
      const message = error instanceof Error ? error.message : "Falha inesperada ao restaurar a versão.";
      return NextResponse.json({ error: `Não foi possível restaurar a versão: ${message}` }, { status: 500 });
    }
  }
  return NextResponse.json({ error: "A gravação concorrente impediu a restauração. Atualize o histórico e tente novamente." }, { status: 409 });
}
