import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDirectory = path.join(appDirectory, "src/app/api");

async function routeFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return routeFiles(entryPath);
    return entry.name === "route.ts" ? [entryPath] : [];
  }));
  return nested.flat();
}

async function main() {
  const routes = await routeFiles(apiDirectory);
  assert.ok(routes.length > 0, "app/api deve conter rotas que o teste possa verificar");
  const unchecked = await Promise.all(routes.map(async (route) => {
    const source = await readFile(route, "utf8");
    const guarded = source.includes("requireOwnedBook(") || source.includes("getCurrentUser()");
    return guarded ? null : path.relative(appDirectory, route);
  }));
  assert.deepEqual(unchecked.filter((route) => route !== null), [], "cada rota da API deve verificar identidade ou posse pelo módulo central");
  process.stdout.write(`✓ ${routes.length} rotas da API usam o módulo central de identidade e posse\n`);
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
