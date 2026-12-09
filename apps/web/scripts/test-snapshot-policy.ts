import assert from "node:assert/strict";
import { AUTO_SNAPSHOT_INTERVAL_MS, autoSnapshotDue, canonicalJson, resolveAutoRetention } from "../src/server/books/snapshot-policy";

const start = new Date("2026-01-01T00:00:00.000Z");
assert.equal(AUTO_SNAPSHOT_INTERVAL_MS, 600_000);
assert.equal(autoSnapshotDue(null, start), true);
assert.equal(autoSnapshotDue(start, new Date(start.getTime() + AUTO_SNAPSHOT_INTERVAL_MS - 1)), false);
assert.equal(autoSnapshotDue(start, new Date(start.getTime() + AUTO_SNAPSHOT_INTERVAL_MS)), true);
assert.equal(resolveAutoRetention(undefined), 50);
assert.equal(resolveAutoRetention("12"), 12);
assert.equal(resolveAutoRetention("-1"), 50);
assert.equal(canonicalJson({ b: 2, a: { d: 4, c: 3 } }), canonicalJson({ a: { c: 3, d: 4 }, b: 2 }));
process.stdout.write("✓ política de snapshots, intervalo, retenção e comparação canônica\n");
