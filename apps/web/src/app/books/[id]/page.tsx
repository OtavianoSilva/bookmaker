import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { BookEditForm } from "./BookEditForm";
import { BookStructure } from "./structure";

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  const book = owner && await prisma.book.findFirst({
    where: { id, ownerId: owner.id }, include: { sections: { orderBy: { position: "asc" } } },
  });
  if (!book) notFound();
  return <main className="app-shell">
    <header className="topbar"><Link href="/" className="brand"><span className="brand-mark">b.</span><span>bookmaker<small>ESCRITA & PUBLICAÇÃO</small></span></Link><Link href="/" className="back-link">← Biblioteca</Link></header>
    <section className="detail-header"><p className="eyebrow">PROJETO DO LIVRO</p><h1>{book.title}</h1><p className="detail-byline">por {book.author}</p>{book.description && <p className="detail-description">{book.description}</p>}<BookEditForm book={book} /></section>
    <BookStructure bookId={book.id} initialSections={book.sections.map((section) => ({ ...section, content: section.content as { type: "doc"; content: Record<string, unknown>[] } }))} />
    <footer className="site-footer"><span>Bookmaker</span><span>Estrutura editorial</span></footer>
  </main>;
}
