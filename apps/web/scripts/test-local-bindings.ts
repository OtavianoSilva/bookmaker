import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

async function main() {
  const workspaceDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
  const rootPackage = JSON.parse(await readFile(path.join(workspaceDirectory, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  const webPackage = JSON.parse(await readFile(path.join(workspaceDirectory, "apps/web/package.json"), "utf8")) as { scripts?: Record<string, string> };
  const compose = await readFile(path.join(workspaceDirectory, "docker-compose.yml"), "utf8");
  assert.match(rootPackage.scripts?.dev ?? "", /pnpm --filter @bookmaker\/web dev/);
  assert.match(webPackage.scripts?.dev ?? "", /--hostname 127\.0\.0\.1/);
  assert.match(webPackage.scripts?.start ?? "", /--hostname 127\.0\.0\.1/);
  assert.match(compose, /127\.0\.0\.1:5432:5432/);
  process.stdout.write("✓ Next dev/start e PostgreSQL publicam somente em loopback por padrão\n");
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
