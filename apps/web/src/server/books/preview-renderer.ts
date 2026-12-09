import { validateBookDocument } from "@bookmaker/book-schema";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function textContent(node: Record<string, unknown>): string {
  const ownText = typeof node.text === "string" ? node.text : "";
  const children = Array.isArray(node.content) ? node.content.map((child) => textContent(record(child))).join("") : "";
  return `${ownText}${children}`;
}

function safeHref(value: unknown): string | null {
  if (typeof value !== "string" || !/^(?:https?:|mailto:|\/[^/]|#)/i.test(value) || /^\s*(?:javascript|data):/i.test(value)) return null;
  return value;
}

function renderMarks(value: unknown, content: string): string {
  if (!Array.isArray(value)) return content;
  return value.reduce((html, rawMark) => {
    const mark = record(rawMark);
    const attrs = record(mark.attrs);
    switch (mark.type) {
      case "bold": return `<strong>${html}</strong>`;
      case "italic": return `<em>${html}</em>`;
      case "underline": return `<u>${html}</u>`;
      case "strike": return `<s>${html}</s>`;
      case "code": return `<code>${html}</code>`;
      case "link": {
        const href = safeHref(attrs.href);
        return href ? `<a href="${escapeHtml(href)}" rel="noopener noreferrer">${html}</a>` : html;
      }
      case "editorialNote": {
        const note = typeof attrs.text === "string" ? attrs.text : "Nota editorial";
        return `<span class="editorial-note" title="${escapeHtml(note)}">${html}</span>`;
      }
      default: return html;
    }
  }, content);
}

function renderNode(value: unknown): string {
  const node = record(value);
  const attrs = record(node.attrs);
  const children = Array.isArray(node.content) ? node.content.map(renderNode).join("") : "";
  switch (node.type) {
    case "doc": return children;
    case "text": return renderMarks(node.marks, escapeHtml(typeof node.text === "string" ? node.text : ""));
    case "paragraph": {
      const paragraphClass = textContent(node).trimStart().startsWith("—") ? " class=\"dialogue\"" : "";
      return `<p${paragraphClass}>${children}</p>`;
    }
    case "heading": {
      const level = typeof attrs.level === "number" && Number.isInteger(attrs.level) && attrs.level >= 1 && attrs.level <= 6 ? attrs.level : 2;
      return `<h${level}>${children}</h${level}>`;
    }
    case "blockquote": return `<blockquote>${children}</blockquote>`;
    case "bulletList": return `<ul>${children}</ul>`;
    case "orderedList": return `<ol>${children}</ol>`;
    case "listItem": return `<li>${children}</li>`;
    case "codeBlock": return `<pre><code>${children}</code></pre>`;
    case "hardBreak": return "<br />";
    case "horizontalRule": return "<hr />";
    case "sceneBreak": return "<p class=\"scene-break\" aria-label=\"Separador de cena\">* * *</p>";
    case "image": {
      const src = safeHref(attrs.src);
      if (!src || /^http:/i.test(src)) return "";
      const alt = typeof attrs.alt === "string" ? attrs.alt : "";
      const title = typeof attrs.title === "string" ? ` title="${escapeHtml(attrs.title)}"` : "";
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${title} />`;
    }
    case "footnote": {
      const note = typeof attrs.text === "string" ? attrs.text : "";
      return `<sup class="footnote" title="${escapeHtml(note)}">${escapeHtml(note)}</sup>`;
    }
    default: return children;
  }
}

export function renderManuscriptPreview(input: unknown): string {
  const validated = validateBookDocument(input, "tolerant");
  return renderNode(validated.data);
}
