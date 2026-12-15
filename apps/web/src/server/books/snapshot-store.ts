import type { Prisma } from "@/generated/prisma/client";
import type { SnapshotKind } from "@/generated/prisma/enums";
import { autoSnapshotDue, resolveAutoRetention } from "./snapshot-policy";

type SnapshotTransaction = Prisma.TransactionClient;
type SnapshotSection = {
  id: string;
  type: string;
  title: string;
  position: number;
  content: Prisma.JsonValue;
};

function toInputJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map(toInputJsonValue);
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, toInputJsonValue(child)]));
  }
  throw new Error("Snapshot JSON contains a non-JSON value.");
}

export function toInputJsonArray(value: unknown[]): Prisma.InputJsonArray {
  return value.map(toInputJsonValue);
}

export function toInputJsonObject(value: unknown): Prisma.InputJsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Snapshot section content must be a JSON object.");
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, toInputJsonValue(child)]));
}

export async function lockBookForSnapshotWrites(tx: SnapshotTransaction, bookId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Book" WHERE "id" = ${bookId} FOR NO KEY UPDATE`;
}

export async function createSnapshot(
  tx: SnapshotTransaction,
  bookId: string,
  kind: SnapshotKind,
  options: { label?: string; content?: Prisma.InputJsonValue; now?: Date } = {},
) {
  await lockBookForSnapshotWrites(tx, bookId);
  let content = options.content;
  if (content === undefined) {
    const sections: SnapshotSection[] = await tx.bookSection.findMany({
      where: { bookId },
      orderBy: { position: "asc" },
      select: { id: true, type: true, title: true, position: true, content: true },
    });
    content = toInputJsonArray(sections.map(({ id, type, title, position, content: sectionContent }) => ({ id, type, title, position, content: sectionContent })));
  }
  const latest = await tx.manuscriptSnapshot.aggregate({ where: { bookId }, _max: { revision: true } });
  const snapshot = await tx.manuscriptSnapshot.create({
    data: {
      bookId,
      revision: (latest._max.revision ?? 0) + 1,
      kind,
      ...(options.label === undefined ? {} : { label: options.label }),
      ...(options.now === undefined ? {} : { createdAt: options.now }),
      content,
    },
  });

  if (kind === "AUTO") {
    const retention = resolveAutoRetention(process.env.BOOKMAKER_AUTO_SNAPSHOT_RETENTION);
    const excess = await tx.manuscriptSnapshot.findMany({
      where: { bookId, kind: "AUTO" },
      orderBy: [{ createdAt: "desc" }, { revision: "desc" }],
      skip: retention,
      select: { id: true },
    });
    if (excess.length) await tx.manuscriptSnapshot.deleteMany({ where: { id: { in: excess.map(({ id }) => id) } } });
  }

  return snapshot;
}

export async function createAutoSnapshotIfDue(tx: SnapshotTransaction, bookId: string, now: Date) {
  await lockBookForSnapshotWrites(tx, bookId);
  const latest = await tx.manuscriptSnapshot.findFirst({
    where: { bookId, kind: "AUTO" },
    orderBy: [{ createdAt: "desc" }, { revision: "desc" }],
    select: { createdAt: true },
  });
  if (!autoSnapshotDue(latest?.createdAt ?? null, now)) return null;
  return createSnapshot(tx, bookId, "AUTO", { now });
}
