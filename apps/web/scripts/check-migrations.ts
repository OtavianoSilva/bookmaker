import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationStatusMessage } from "./migration-status";

const appDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const prismaCli = path.join(appDirectory, "node_modules/prisma/build/index.js");
const result = spawnSync(process.execPath, [prismaCli, "migrate", "status"], {
  cwd: appDirectory,
  encoding: "utf8",
  windowsHide: true,
});
const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
const message = migrationStatusMessage(output, result.status);
if (message) {
  process.stderr.write(`${message}\n${output.trim()}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write("Migrations em dia. Iniciando o servidor local.\n");
}
