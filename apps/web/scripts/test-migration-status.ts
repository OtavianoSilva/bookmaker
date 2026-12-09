import assert from "node:assert/strict";
import { migrationStatusMessage } from "./migration-status";

assert.equal(migrationStatusMessage("Database schema is up to date!", 0), null);
assert.equal(migrationStatusMessage("Following migration has not yet been applied: 20261209000000_snapshot_kinds", 1), "Há migrations pendentes no banco. Rode pnpm db:migrate antes de iniciar o servidor.");
assert.match(migrationStatusMessage("Can't reach database server", 1) ?? "", /Confira o PostgreSQL/);
process.stdout.write("✓ predev interrompe diante de migration pendente com instrução em português\n");
