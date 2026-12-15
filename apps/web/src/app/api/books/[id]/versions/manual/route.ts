import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSnapshot } from "@/server/books/snapshot-store";
import { requireOwnedBook } from "@/server/books/access";
import { isPrismaSnapshotRevisionConflict, isPrismaWriteConflict } from "@/server/books/prisma-errors";

type Context = { params: Promise<{ id: string }> };
const BodySchema = z.object({ label: z.string().trim().max(120).optional() }).strict();

export async function POST(request: Request, { params }: Context) {
  const { id: bookId } = await params;
  if (!await requireOwnedBook(bookId)) return NextResponse.json({ error: "Livro não encontrado." }, { status: 404 });
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nome do ponto de restauração inválido." }, { status: 400 });

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const snapshot = await prisma.$transaction(
        (tx) => createSnapshot(tx, bookId, "MANUAL", { label: parsed.data.label || undefined }),
        { isolationLevel: "ReadCommitted" },
      );
      return NextResponse.json({ id: snapshot.id, revision: snapshot.revision, createdAt: snapshot.createdAt, kind: snapshot.kind, label: snapshot.label }, { status: 201 });
    } catch (error: unknown) {
      const retryable = isPrismaWriteConflict(error) || isPrismaSnapshotRevisionConflict(error);
      if (!retryable) {
        const reason = error instanceof Error ? error.message : "falha inesperada";
        return NextResponse.json({ error: `Não foi possível criar o ponto de restauração: ${reason}` }, { status: 500 });
      }
      if (attempt === 2) {
        return NextResponse.json({ error: "A criação do ponto de restauração está concorrida. Tente novamente." }, { status: 503 });
      }
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
  return NextResponse.json({ error: "A criação do ponto de restauração está concorrida. Tente novamente." }, { status: 503 });
}
