import { z } from "zod";

export const DOCUMENT_LIMITS = { maxDepth: 100, maxNodes: 100_000, maxBytes: 2_000_000, maxTextLength: 300_000 } as const;
export const EDITOR_NODE_NAMES = ["doc", "paragraph", "heading", "blockquote", "bulletList", "orderedList", "listItem", "codeBlock", "hardBreak", "horizontalRule", "image", "sceneBreak", "footnote", "text"] as const;
export const EDITOR_MARK_NAMES = ["bold", "italic", "strike", "code", "link", "underline", "editorialNote"] as const;

type Issue = { path: string; problem: string };
const nodes = new Set<string>(EDITOR_NODE_NAMES), marks = new Set<string>(EDITOR_MARK_NAMES);
const markAttrs: Record<string, string[]> = { link: ["href", "target", "rel", "class", "title"], editorialNote: ["id", "text"] };
const nodeAttrs: Record<string, string[]> = { heading: ["level"], orderedList: ["start", "type"], codeBlock: ["language"], image: ["src", "alt", "title", "width", "height"], footnote: ["text"] };
const safeUrl = (value: unknown) => typeof value === "string" && !/^\s*(?:javascript|data):/i.test(value) && /^(?:https?:|mailto:|\/|#)/i.test(value);

function inspect(value: unknown, path: string, depth: number, issues: Issue[], counts: { nodes: number; text: number }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) { issues.push({ path, problem: "node-not-object" }); return; }
  const n = value as Record<string, unknown>; counts.nodes++;
  if (depth > DOCUMENT_LIMITS.maxDepth) issues.push({ path, problem: "depth-limit" });
  if (counts.nodes > DOCUMENT_LIMITS.maxNodes) issues.push({ path, problem: "node-limit" });
  if (typeof n.type !== "string" || !nodes.has(n.type)) issues.push({ path, problem: "unknown-node" });
  const allowed = nodeAttrs[typeof n.type === "string" ? n.type : ""] ?? [];
  for (const key of Object.keys(n)) if (!["type", "attrs", "content", "text", "marks"].includes(key)) issues.push({ path: `${path}.${key}`, problem: "unexpected-attribute" });
  if (n.attrs !== undefined) {
    if (!n.attrs || typeof n.attrs !== "object" || Array.isArray(n.attrs)) issues.push({ path: `${path}.attrs`, problem: "invalid-attributes" });
    else for (const key of Object.keys(n.attrs as object)) if (!allowed.includes(key)) issues.push({ path: `${path}.attrs.${key}`, problem: "unexpected-attribute" });
  }
  if (n.type === "heading" && ![1, 2, 3, 4, 5, 6].includes((n.attrs as { level?: number } | undefined)?.level ?? 1)) issues.push({ path: `${path}.attrs.level`, problem: "invalid-heading-level" });
  if (n.type === "image" && !safeUrl((n.attrs as { src?: unknown } | undefined)?.src)) issues.push({ path: `${path}.attrs.src`, problem: "unsafe-image-url" });
  if (n.type === "image" && /^\s*http:/i.test(String((n.attrs as { src?: unknown } | undefined)?.src ?? ""))) issues.push({ path: `${path}.attrs.src`, problem: "insecure-image-url" });
  if (n.text !== undefined) {
    if (n.type !== "text" || typeof n.text !== "string") issues.push({ path: `${path}.text`, problem: "invalid-text" });
    else {
      counts.text += n.text.length;
      if (counts.text > DOCUMENT_LIMITS.maxTextLength) issues.push({ path: `${path}.text`, problem: "text-size-limit" });
    }
  }
  if (n.marks !== undefined) {
    if (!Array.isArray(n.marks)) issues.push({ path: `${path}.marks`, problem: "invalid-marks" });
    else n.marks.forEach((mark, i) => {
      if (!mark || typeof mark !== "object" || Array.isArray(mark) || typeof (mark as { type?: unknown }).type !== "string" || !marks.has((mark as { type: string }).type)) { issues.push({ path: `${path}.marks[${i}]`, problem: "unknown-mark" }); return; }
      const m = mark as { type: string; attrs?: Record<string, unknown> };
      if (m.attrs) for (const key of Object.keys(m.attrs)) if (!(markAttrs[m.type] ?? []).includes(key)) issues.push({ path: `${path}.marks[${i}].attrs.${key}`, problem: "unexpected-attribute" });
      if (m.type === "link" && !safeUrl(m.attrs?.href)) issues.push({ path: `${path}.marks[${i}].attrs.href`, problem: "unsafe-link-url" });
    });
  }
  if (n.content !== undefined) {
    if (!Array.isArray(n.content)) issues.push({ path: `${path}.content`, problem: "invalid-content" });
    else n.content.forEach((child, i) => inspect(child, `${path}.content[${i}]`, depth + 1, issues, counts));
  }
}

export function validateBookDocument(input: unknown, mode: "strict" | "tolerant" = "strict") {
  const issues: Issue[] = [];
  if (new TextEncoder().encode(JSON.stringify(input ?? null)).byteLength > DOCUMENT_LIMITS.maxBytes) issues.push({ path: "$", problem: "document-size-limit" });
  const root = input as { type?: string; content?: unknown } | null;
  if (!root || root.type !== "doc" || !Array.isArray(root.content)) issues.push({ path: "$.content", problem: "invalid-document-root" });
  inspect(input, "$", 0, issues, { nodes: 0, text: 0 });
  if (issues.length === 0 && input && typeof input === "object" && root?.type === "doc") return { success: true as const, data: input as BookDocument, issues: [] as Issue[] };
  if (mode === "strict") return { success: false as const, issues };
  const changes: Issue[] = [];
  const normalize = (v: unknown, path: string): Record<string, unknown> | null => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const n = v as Record<string, unknown>;
    if (typeof n.type !== "string" || !nodes.has(n.type)) { changes.push({ path, problem: "replaced-unknown-node" }); return { type: "paragraph", content: [{ type: "text", text: collectText(n) }] }; }
    const out: Record<string, unknown> = { type: n.type };
    if (n.attrs && typeof n.attrs === "object") {
      const attrs = Object.fromEntries(Object.entries(n.attrs as Record<string, unknown>).filter(([k]) => (nodeAttrs[n.type as string] ?? []).includes(k)));
      if (Object.keys(attrs).length) out.attrs = attrs;
    }
    if (n.text !== undefined && n.type === "text") out.text = String(n.text);
    if (Array.isArray(n.marks)) out.marks = n.marks.filter((m) => !!m && typeof m === "object" && marks.has((m as {type?: string}).type ?? "")).map((m) => {
      const mark = m as { type: string; attrs?: Record<string, unknown> };
      const attrs = Object.fromEntries(Object.entries(mark.attrs ?? {}).filter(([k]) => (markAttrs[mark.type] ?? []).includes(k)));
      if (mark.type === "link" && !safeUrl(attrs.href)) { changes.push({ path: `${path}.marks`, problem: "removed-unsafe-link" }); return null; }
      return { type: mark.type, ...(Object.keys(attrs).length ? { attrs } : {}) };
    }).filter(Boolean);
    if (Array.isArray(n.content)) out.content = n.content.map((c, i) => normalize(c, `${path}.content[${i}]`)).filter(Boolean);
    if (n.type === "heading" && ![1,2,3,4,5,6].includes((out.attrs as {level?:number}|undefined)?.level ?? 1)) { out.attrs = { ...(out.attrs as object ?? {}), level: 1 }; changes.push({ path: `${path}.attrs.level`, problem: "normalized-heading-level" }); }
    if (n.type === "image" && (!safeUrl((out.attrs as {src?:unknown}|undefined)?.src) || /^\s*http:/i.test(String((out.attrs as {src?:unknown}|undefined)?.src ?? "")))) { changes.push({ path: `${path}.attrs.src`, problem: "removed-unsafe-image" }); return null; }
    return out;
  };
  const cleaned = normalize(input, "$") ?? { type: "doc", content: [] };
  if (cleaned.type !== "doc") return { success: true as const, data: { type: "doc", content: [cleaned] } as BookDocument, issues, changes };
  return { success: true as const, data: cleaned as BookDocument, issues, changes };
}
function collectText(v: Record<string, unknown>): string { return `${typeof v.text === "string" ? v.text : ""}${Array.isArray(v.content) ? v.content.map((c) => c && typeof c === "object" ? collectText(c as Record<string, unknown>) : "").join("") : ""}`; }
export const BookDocumentSchema = { safeParse(value: unknown) { const result = validateBookDocument(value); return result.success ? result : { success: false as const, error: { issues: result.issues } }; } };
export type BookDocument = { type: "doc"; content: Record<string, unknown>[] };
export const BookInputSchema = z.object({ title: z.string().trim().min(1).max(200), subtitle: z.string().trim().max(300).nullable().optional(), author: z.string().trim().min(1).max(200), description: z.string().trim().max(5000).nullable().optional(), language: z.string().trim().min(2).max(20).default("pt-BR") });
export const BookSectionInputSchema = z.object({ type: z.enum(["TITLE_PAGE", "COPYRIGHT", "DEDICATION", "EPIGRAPH", "TABLE_OF_CONTENTS", "PART", "CHAPTER", "SECTION", "EPILOGUE", "ACKNOWLEDGMENTS", "ABOUT_AUTHOR", "APPENDIX"]), title: z.string().trim().min(1).max(200), position: z.number().int().nonnegative(), content: z.any() });
export type BookInput = z.infer<typeof BookInputSchema>;
export type BookSectionInput = z.infer<typeof BookSectionInputSchema>;

export * from "./templates";
