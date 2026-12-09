import assert from "node:assert/strict";
import { isPrismaWriteConflict, prismaErrorCode } from "../src/server/books/prisma-errors";

assert.equal(prismaErrorCode({ code: "P2002" }), "P2002");
assert.equal(prismaErrorCode({ detail: "not a prisma code" }), undefined);
assert.equal(prismaErrorCode(null), undefined);
assert.equal(isPrismaWriteConflict({ code: "P2034" }), true);
assert.equal(isPrismaWriteConflict({ code: "P2002" }), true);
assert.equal(isPrismaWriteConflict({ code: "P2025" }), false);
process.stdout.write("✓ classificação compartilhada de conflitos Prisma\n");
