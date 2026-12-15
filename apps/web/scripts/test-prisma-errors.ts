import assert from "node:assert/strict";
import { isPrismaSnapshotRevisionConflict, isPrismaWriteConflict, prismaErrorCode } from "../src/server/books/prisma-errors";

assert.equal(prismaErrorCode({ code: "P2002" }), "P2002");
assert.equal(prismaErrorCode({ detail: "not a prisma code" }), undefined);
assert.equal(prismaErrorCode(null), undefined);
assert.equal(isPrismaWriteConflict({ code: "P2034" }), true);
assert.equal(isPrismaWriteConflict({ code: "P2010", meta: { driverAdapterError: { cause: { originalCode: "40001" } } } }), true);
assert.equal(isPrismaWriteConflict({ code: "P2010", meta: { driverAdapterError: { cause: { originalCode: 40001 } } } }), true);
assert.equal(isPrismaWriteConflict({ code: "P2010", meta: { driverAdapterError: { cause: { originalCode: "40P01" } } } }), true);
assert.equal(isPrismaWriteConflict({ code: "P2010", meta: { driverAdapterError: { cause: { originalCode: "23505" } } } }), false);
assert.equal(isPrismaWriteConflict({ code: "P2002" }), false);
assert.equal(isPrismaWriteConflict({ code: "P2025" }), false);
assert.equal(isPrismaSnapshotRevisionConflict({ code: "P2002", meta: { target: ["bookId", "revision"] } }), true);
assert.equal(isPrismaSnapshotRevisionConflict({ code: "P2002", meta: { target: "ManuscriptSnapshot_bookId_revision_key" } }), true);
assert.equal(isPrismaSnapshotRevisionConflict({ code: "P2002", meta: { target: ["bookId", "position"] } }), false);
assert.equal(isPrismaSnapshotRevisionConflict({ code: "P2034" }), false);
process.stdout.write("✓ classificação compartilhada de conflitos Prisma\n");
