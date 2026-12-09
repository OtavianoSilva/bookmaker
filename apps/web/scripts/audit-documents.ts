import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BookDocumentSchema } from "@bookmaker/book-schema";
import { prisma } from "../src/lib/prisma";

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env") });
const testOnly = process.argv.includes("--test");
const dbName = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).pathname.slice(1) : "";
if (testOnly && !dbName.endsWith("_test")) throw new Error("--test exige DATABASE_URL apontando para banco com sufixo _test.");
async function main() {
try {
  const sections = await prisma.bookSection.findMany({ select: { id: true, bookId: true, book: { select: { title: true } }, type: true, content: true } });
  const snapshots = await prisma.manuscriptSnapshot.findMany({ select: { id: true, bookId: true, book: { select: { title: true } }, content: true } });
  const report: Array<{ id: string; book: string; section: string; problem: string; path: string }> = [];
  for (const section of sections) {
    const result = BookDocumentSchema.safeParse(section.content);
    if (!result.success) for (const issue of result.error.issues) report.push({ id: section.id, book: section.book.title, section: section.type, problem: issue.code, path: issue.path.join(".") });
  }
  for (const snapshot of snapshots) {
    if (!Array.isArray(snapshot.content)) { report.push({ id: snapshot.id, book: snapshot.book.title, section: "snapshot", problem: "invalid-snapshot", path: "$" }); continue; }
    snapshot.content.forEach((item, i) => {
      const data = item && typeof item === "object" ? item as Record<string, unknown> : {};
      const result = BookDocumentSchema.safeParse(data.content);
      if (!result.success) for (const issue of result.error.issues) report.push({ id: snapshot.id, book: snapshot.book.title, section: String(data.type ?? `section[${i}]`), problem: issue.code, path: `$.content[${i}].${issue.path.join(".")}` });
    });
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally { await prisma.$disconnect(); }
}
void main();
