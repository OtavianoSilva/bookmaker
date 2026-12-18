import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireOwnedBook } from "@/server/books/access";
import { BookEditForm } from "./BookEditForm";
import { BookStructure } from "./structure";
import { BOOK_FORMATS, BookDesignSelectionSchema, DEFAULT_BOOK_DESIGN } from "@bookmaker/book-schema";
import { loadTemplateCatalog } from "@/server/templates/catalog";
import { PublicationDesigner } from "./PublicationDesigner";
import { renderPublicationSection, type BookDesignOverrides } from "@bookmaker/publication-engine";
import { createResolvedBookDesign, InvalidStoredDesignError, readBookDesignOverrides, readResolvedBookDesign } from "@/server/books/resolved-design";
import { ExportPanel } from "./ExportPanel";
import { getPreviewConfig } from "@/server/previews/preview-config";
import { PreviewWorkspace } from "./preview/PreviewWorkspace";
import { BookProjectTabs } from "./ProjectTabs";

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const access = await requireOwnedBook(id);
  const book = access && await prisma.book.findFirst({
    where: { id, ownerId: access.ownerId }, include: { sections: { orderBy: { position: "asc" } }, design: true },
  });
  if (!book) notFound();
  const design = book.design
    ? BookDesignSelectionSchema.parse({ templateId: book.design.themeId, formatId: book.design.trimSize })
    : DEFAULT_BOOK_DESIGN;
  const templates = await loadTemplateCatalog();
  let initialOverrides: BookDesignOverrides;
  let designNeedsRepair = false;
  try {
    await readResolvedBookDesign(design, book.design?.customOptions);
    initialOverrides = readBookDesignOverrides(book.design?.customOptions);
  } catch (error) {
    if (!(error instanceof InvalidStoredDesignError)) throw error;
    await createResolvedBookDesign(design);
    try { initialOverrides = readBookDesignOverrides(book.design?.customOptions); }
    catch { initialOverrides = {}; }
    designNeedsRepair = true;
  }
  const previewSection = book.sections.find(({ type }) => type === "CHAPTER") ?? book.sections[0];
  const previewSectionHtml = renderPublicationSection({
    id: "preview-chapter",
    type: "CHAPTER",
    title: previewSection?.title ?? "Prévia",
    position: 0,
    content: previewSection?.content ?? { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Adicione conteúdo ao manuscrito para ver uma prévia." }] }] },
  }, "tolerant");
  const viewerOrigin = getPreviewConfig().viewerOrigin;
  return <main className="app-shell">
    <header className="topbar"><Link href="/" className="brand"><span className="brand-mark">b.</span><span>bookmaker<small>ESCRITA & PUBLICAÇÃO</small></span></Link><Link href="/" className="back-link">← Biblioteca</Link></header>
    <section className="detail-header"><p className="eyebrow">PROJETO DO LIVRO</p><h1>{book.title}</h1><p className="detail-byline">por {book.author}</p>{book.description && <p className="detail-description">{book.description}</p>}<BookEditForm book={book} /></section>
    <BookProjectTabs initialTab={query.tab === "preview" ? "preview" : "project"} project={
      <>
        <PublicationDesigner bookId={book.id} initialDesign={design} initialOverrides={initialOverrides} designNeedsRepair={designNeedsRepair} templates={templates} previewSectionHtml={previewSectionHtml} />
        <ExportPanel bookId={book.id} />
        <BookStructure bookId={book.id} initialSections={book.sections.map((section) => ({ ...section, content: section.content as { type: "doc"; content: Record<string, unknown>[] } }))} />
      </>
    } preview={
      <PreviewWorkspace
        book={{
          id: book.id,
          title: book.title,
          author: book.author,
          sectionCount: book.sections.length,
          templateName: templates.find(({ manifest }) => manifest.id === design.templateId)?.manifest.name ?? design.templateId,
          formatLabel: BOOK_FORMATS.find((item) => item.id === design.formatId)?.label ?? design.formatId,
          formatWidthMm: BOOK_FORMATS.find((item) => item.id === design.formatId)?.widthMm ?? 210,
          formatHeightMm: BOOK_FORMATS.find((item) => item.id === design.formatId)?.heightMm ?? 297,
        }}
        viewerOrigin={viewerOrigin}
      />
    } />
    <footer className="site-footer"><span>Bookmaker</span><span>Estrutura editorial</span></footer>
  </main>;
}
