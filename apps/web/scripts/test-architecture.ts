import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDirectory = path.join(appDirectory, "src");

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") ? [entryPath] : [];
  }));
  return nested.flat();
}

async function main() {
  const files = await sourceFiles(sourceDirectory);
  const storageReferences = await Promise.all(files.map(async (file) => {
    const source = await readFile(file, "utf8");
    return /BookStorage|prismaBookStorage/.test(source) ? path.relative(appDirectory, file) : null;
  }));
  assert.deepEqual(storageReferences.filter((file) => file !== null), [], "BookStorage está fora de uso e não deve permanecer como abstração órfã");
  const duplicatedPrismaErrors = await Promise.all(files.map(async (file) => {
    const source = await readFile(file, "utf8");
    return /function (?:prismaCode|isRetryable|isRevisionCollision)\(/.test(source) ? path.relative(appDirectory, file) : null;
  }));
  assert.deepEqual(duplicatedPrismaErrors.filter((file) => file !== null), [], "classificação repetida de conflitos Prisma deve viver em um módulo compartilhado");
  process.stdout.write("✓ arquitetura não mantém abstrações de persistência sem uso\n");
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
