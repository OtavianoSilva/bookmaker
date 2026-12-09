import assert from "node:assert/strict";
import { BookDocumentSchema, DOCUMENT_LIMITS, EDITOR_MARK_NAMES, EDITOR_NODE_NAMES } from "@bookmaker/book-schema";
import { getSchema } from "@tiptap/core";
import { editorExtensions } from "../src/editor/extensions";

const text = (value = "x") => ({ type: "text", text: value });
const doc = (node: unknown = { type: "paragraph", content: [text()] }) => ({ type: "doc", content: [node] });
assert.equal(BookDocumentSchema.safeParse(doc({ type: "mystery" })).success, false, "nó desconhecido deve falhar");
assert.equal(BookDocumentSchema.safeParse({ type: "doc", content: [{ type: "paragraph", content: [{ ...text(), marks: [{ type: "mystery" }] }] }] }).success, false, "marca desconhecida deve falhar");
assert.equal(BookDocumentSchema.safeParse(doc({ type: "paragraph", unexpected: true })).success, false, "atributo inesperado deve falhar");
assert.equal(BookDocumentSchema.safeParse(doc({ type: "heading", attrs: { level: 7 } })).success, false, "nível de heading inválido deve falhar");
assert.equal(BookDocumentSchema.safeParse(doc({ type: "paragraph", content: [{ ...text(), marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] })).success, false);
for (const href of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:text/html,hello"]) {
  assert.equal(BookDocumentSchema.safeParse(doc({ type: "paragraph", content: [{ ...text(), marks: [{ type: "link", attrs: { href } }] }] })).success, false, `link URL must be rejected: ${JSON.stringify(href)}`);
}
for (const src of ["data:image/png;base64,AAAA", "http://example.test/image.png"]) assert.equal(BookDocumentSchema.safeParse(doc({ type: "image", attrs: { src } })).success, false);
let nested: unknown = text(); for (let i = 0; i < 200; i++) nested = { type: "blockquote", content: [nested] };
assert.equal(BookDocumentSchema.safeParse(doc(nested)).success, false, "profundidade 200 deve falhar");
assert.equal(BookDocumentSchema.safeParse(doc({ type: "paragraph", content: [text("x".repeat(DOCUMENT_LIMITS.maxBytes + 1))] })).success, false, "documento acima do limite deve falhar");
assert.equal(BookDocumentSchema.safeParse(doc({ type: "paragraph", content: [text("x".repeat(300_000))] })).success, true, "capítulo de 300 mil caracteres deve ser aceito");
const actualSchema = getSchema(editorExtensions);
assert.deepEqual(Object.keys(actualSchema.nodes).sort(), [...EDITOR_NODE_NAMES].sort(), "schema e extensões divergem em nós");
assert.deepEqual(Object.keys(actualSchema.marks).sort(), [...EDITOR_MARK_NAMES].sort(), "schema e extensões divergem em marcas");
process.stdout.write("✓ schema estrito e extensões do editor\n");
