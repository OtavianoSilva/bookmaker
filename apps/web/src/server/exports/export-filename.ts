export function exportFilename(bookTitle: string): string {
  const normalized = bookTitle.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const slug = normalized.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/g, "");
  const safeSlug = slug && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(slug) ? slug : "livro";
  return `${safeSlug}.pdf`;
}

export function exportContentDisposition(bookTitle: string): string {
  const filename = exportFilename(bookTitle);
  return `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
