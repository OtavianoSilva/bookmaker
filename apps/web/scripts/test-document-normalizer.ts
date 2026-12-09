import assert from "node:assert/strict";
import { validateBookDocument } from "@bookmaker/book-schema";

const legacy = { type: "doc", content: [{ type: "legacyUnknown", content: [{ type: "text", text: "Texto preservado." }] }] };
const normalized = validateBookDocument(legacy, "tolerant");
assert.equal(normalized.success, true);
if (!normalized.success || !normalized.data) throw new Error("normalização tolerante deveria produzir um documento");
assert.deepEqual(normalized.data, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Texto preservado." }] }] });
assert.ok(normalized.changes?.some(({ path }) => path === "$.content[0]"));
const strict = validateBookDocument(legacy);
assert.equal(strict.success, false);
process.stdout.write("✓ normalizador preserva texto legado e registra o caminho estrutural\n");
