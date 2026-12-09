import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { BookEditForm } from "./BookEditForm";
import { BookStructure } from "./structure";
import { BookDesignSelectionSchema, DEFAULT_BOOK_DESIGN } from "@bookmaker/book-schema";
import { loadTemplateCatalog } from "@/server/templates/catalog";
import { renderManuscriptPreview } from "@/server/books/preview-renderer";
import { PublicationDesigner } from "./PublicationDesigner";
import { ResolvedDesignSchema, resolveDesign } from "@bookmaker/publication-engine";

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireOwnedBook(id);
  const book = access && await prisma.book.findFirst({
    where: { id, ownerId: access.ownerId }, include: { sections: { orderBy: { position: "asc" } }, design: true },
  });
  if (!book) notFound();
  const design = book.design
    ? BookDesignSelectionSchema.parse({ templateId: book.design.themeId, formatId: book.design.trimSize })
    : DEFAULT_BOOK_DESIGN;
  const templates = await loadTemplateCatalog();
  const designTemplate = templates.find(({ manifest }) => manifest.id === design.templateId);
  if (!designTemplate) throw new Error("O template salvo para este livro não está disponível.");
  const savedOptions = book.design?.customOptions;
  const savedResolvedDesign = savedOptions && typeof savedOptions === "object" && "resolvedDesign" in savedOptions
    ? ResolvedDesignSchema.safeParse(savedOptions.resolvedDesign)
    : null;
  const initialResolvedDesign = savedResolvedDesign?.success && savedResolvedDesign.data.templateId === design.templateId && savedResolvedDesign.data.formatId === design.formatId
    ? savedResolvedDesign.data
    : resolveDesign({ ...designTemplate, formatId: design.formatId });
  const previewSection = book.sections.find(({ type }) => type === "CHAPTER") ?? book.sections[0];
  const previewHtml = previewSection
    ? renderManuscriptPreview(previewSection.content)
    : "<p>Adicione conteúdo ao manuscrito para ver uma prévia.</p>";
  return <main className="app-shell">
    <header className="topbar"><Link href="/" className="brand"><span className="brand-mark">b.</span><span>bookmaker<small>ESCRITA & PUBLICAÇÃO</small></span></Link><Link href="/" className="back-link">← Biblioteca</Link></header>
    <section className="detail-header"><p className="eyebrow">PROJETO DO LIVRO</p><h1>{book.title}</h1><p className="detail-byline">por {book.author}</p>{book.description && <p className="detail-description">{book.description}</p>}<BookEditForm book={book} /></section>
    <PublicationDesigner bookId={book.id} initialDesign={design} initialResolvedDesign={initialResolvedDesign} templates={templates} previewHtml={previewHtml} />
    <BookStructure bookId={book.id} initialSections={book.sections.map((section) => ({ ...section, content: section.content as { type: "doc"; content: Record<string, unknown>[] } }))} />
    <footer className="site-footer"><span>Bookmaker</span><span>Estrutura editorial</span></footer>
  </main>;
}
