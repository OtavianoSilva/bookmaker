import "./load-test-env";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspaceDirectory = path.resolve(appDirectory, "../..");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for the migration compatibility test.");
const sourceUrl = new URL(databaseUrl);
if (!sourceUrl.pathname.replace(/^\//, "").endsWith("_test")) throw new Error("Migration compatibility tests require a database ending in _test.");

const upgradeUrl = new URL(process.env.BOOKMAKER_UPGRADE_TEST_DATABASE_URL ?? sourceUrl.toString());
if (!upgradeUrl.pathname.replace(/^\//, "").endsWith("_test")) throw new Error("Migration compatibility tests require a database ending in _test.");
async function runMigrationUpgrade() {
const admin = new Client({ connectionString: sourceUrl.toString() });
await admin.connect();
try {
  await admin.query("CREATE DATABASE bookmaker_upgrade_test");
  process.stdout.write("Created isolated migration-upgrade test database.\n");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "42P04")) throw error;
  process.stdout.write("Using isolated migration-upgrade test database.\n");
} finally {
  await admin.end();
}

const database = new Client({ connectionString: upgradeUrl.toString() });
await database.connect();
try {
  const existing = await database.query<{ exists: boolean }>("SELECT to_regclass('public.\"ManuscriptSnapshot\"') IS NOT NULL AS exists");
  if (!existing.rows[0]?.exists) {
    const initial = await readFile(path.join(workspaceDirectory, "apps/web/prisma/migrations/20261207000000_init/migration.sql"), "utf8");
    const sectionRevision = await readFile(path.join(workspaceDirectory, "apps/web/prisma/migrations/20261208000000_section_revision/migration.sql"), "utf8");
    await database.query(initial);
    await database.query(sectionRevision);
    process.stdout.write("Seeded a pre-migration snapshot in the isolated upgrade database.\n");
  }

  // Keep the persistent _test database usable after interrupted or older test runs.
  await database.query('INSERT INTO "User" ("id", "email", "displayName") VALUES ($1, $2, $3) ON CONFLICT ("id") DO NOTHING', ["migration-test-user", "autora@bookmaker.local", "Autora"]);
  await database.query('INSERT INTO "Book" ("id", "ownerId", "title", "author", "updatedAt") VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING', ["migration-test-book", "migration-test-user", "Livro de migração", "Autora"]);
  const oldSnapshot = [{ id: "migration-test-section", type: "CHAPTER", title: "Capítulo legado", position: 0, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto legado" }] }] } }];
  await database.query('INSERT INTO "ManuscriptSnapshot" ("id", "bookId", "revision", "content") VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT ("id") DO NOTHING', ["migration-test-snapshot", "migration-test-book", 1, JSON.stringify(oldSnapshot)]);
  await database.query('INSERT INTO "ExportJob" ("id", "bookId", "themeId", "trimSize") VALUES ($1, $2, $3, $4) ON CONFLICT ("id") DO NOTHING', ["migration-test-export", "migration-test-book", "classic-novel", "A5"]);
  await database.query('UPDATE "ExportJob" SET "status" = $2, "format" = $3, "themeId" = $4, "trimSize" = $5, "outputSize" = NULL, "resolvedDesign" = NULL WHERE "id" = $1', ["migration-test-export", "QUEUED", "pdf", "classic-novel", "A5"]);

  const kindType = await database.query<{ exists: boolean }>("SELECT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SnapshotKind') AS exists");
  if (!kindType.rows[0]?.exists) {
    const migration = await readFile(path.join(workspaceDirectory, "apps/web/prisma/migrations/20261209000000_snapshot_kinds_retention/migration.sql"), "utf8");
    await database.query(migration);
  }
  const exportColumns = await database.query<{ exists: boolean }>("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ExportJob' AND column_name = 'resolvedDesign') AS exists");
  if (!exportColumns.rows[0]?.exists) {
    const migration = await readFile(path.join(workspaceDirectory, "apps/web/prisma/migrations/20261210000000_export_job_execution/migration.sql"), "utf8");
    await database.query(migration);
  }
  const queueGate = await database.query<{ exists: boolean }>("SELECT to_regclass('public.\"ExportQueueGate\"') IS NOT NULL AS exists");
  if (!queueGate.rows[0]?.exists) {
    const migration = await readFile(path.join(workspaceDirectory, "apps/web/prisma/migrations/20261210010000_export_queue_package/migration.sql"), "utf8");
    await database.query(migration);
  }
  const preserved = await database.query<{ kind: string; label: string | null; content: unknown }>('SELECT "kind"::text AS kind, "label", "content" FROM "ManuscriptSnapshot" WHERE "id" = $1', ["migration-test-snapshot"]);
  assert.equal(preserved.rows[0]?.kind, "AUTO");
  assert.equal(preserved.rows[0]?.label, null);
  assert.ok(JSON.stringify(preserved.rows[0]?.content).includes("Texto legado"));
  const oldExport = await database.query<{ status: string; format: string; themeId: string; outputSize: number | null; resolvedDesign: unknown }>('SELECT "status"::text AS status, "format", "themeId", "outputSize", "resolvedDesign" FROM "ExportJob" WHERE "id" = $1', ["migration-test-export"]);
  assert.equal(oldExport.rows[0]?.status, "QUEUED");
  assert.equal(oldExport.rows[0]?.format, "pdf");
  assert.equal(oldExport.rows[0]?.themeId, "classic-novel");
  assert.equal(oldExport.rows[0]?.outputSize, null);
  assert.equal(oldExport.rows[0]?.resolvedDesign, null);
  const hashColumn = await database.query<{ exists: boolean }>("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ExportJob' AND column_name = 'contentHash') AS exists");
  assert.equal(hashColumn.rows[0]?.exists, true);
} finally {
  await database.end();
}

const portProbe = createServer();
await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const port = (portProbe.address() as AddressInfo).port;
await new Promise<void>((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));
const baseUrl = `http://127.0.0.1:${port}`;
const nextCli = path.join(appDirectory, "node_modules", "next", "dist", "bin", "next");
const serverEnvironment: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: upgradeUrl.toString() };
delete serverEnvironment.NODE_OPTIONS;
const server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: appDirectory,
  env: serverEnvironment,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
let serverOutput = "";
server.stdout.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-3000); });
server.stderr.on("data", (chunk: Buffer) => { serverOutput = `${serverOutput}${chunk.toString()}`.slice(-3000); });

async function main() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/books`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) break;
    } catch { /* wait for the isolated migration database server */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const versionsResponse = await fetch(`${baseUrl}/api/books/migration-test-book/versions?kind=AUTO`);
  assert.equal(versionsResponse.status, 200, serverOutput);
  const versions = await versionsResponse.json() as Array<{ id: string; kind: string }>;
  assert.ok(versions.some(({ id, kind }) => id === "migration-test-snapshot" && kind === "AUTO"));
  const restoreResponse = await fetch(`${baseUrl}/api/books/migration-test-book/versions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ snapshotId: "migration-test-snapshot" }),
  });
  assert.equal(restoreResponse.status, 200, await restoreResponse.text());
  const bookResponse = await fetch(`${baseUrl}/api/books/migration-test-book`);
  assert.equal(bookResponse.status, 200);
  const book = await bookResponse.json() as { sections: Array<{ id: string; title: string; content: unknown }> };
  const restored = book.sections.find(({ id }) => id === "migration-test-section");
  assert.equal(restored?.title, "Capítulo legado");
  assert.ok(JSON.stringify(restored?.content).includes("Texto legado"));
  process.stdout.write("✓ migration preserves, lists and restores a snapshot that existed before the new columns.\n");
}

await main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n${serverOutput}\n`);
  process.exitCode = 1;
}).finally(() => {
  server.kill();
});
}

void runMigrationUpgrade().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
