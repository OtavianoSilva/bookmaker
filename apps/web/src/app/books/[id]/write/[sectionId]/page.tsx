import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ManuscriptEditor } from "../../ManuscriptEditor";

export default async function WritingPage({ params }: { params: Promise<{ id: string; sectionId: string }> }) {
  const { id, sectionId } = await params;
  const owner = await prisma.user.findUnique({ where: { email: "autora@bookmaker.local" }, select: { id: true } });
  const book = owner && await prisma.book.findFirst({ where: { id, ownerId: owner.id }, include: { sections: { orderBy: { position: "asc" } } } });
  if (!book || !book.sections.some(({ id: itemId }) => itemId === sectionId)) notFound();
  return <main className="writing-shell">
    <header className="writing-topbar">
      <Link href={`/books/${book.id}`} className="writing-back" aria-label="Voltar à estrutura do livro">← Estrutura</Link>
      <Link href="/" className="writing-brand">bookmaker</Link>
      <span className="writing-book-name">{book.title}</span>
    </header>
    <ManuscriptEditor bookId={book.id} initialSections={book.sections.map((section) => ({ id: section.id, type: section.type, title: section.title, position: section.position, revision: section.revision, content: section.content as { type: "doc"; content: Record<string, unknown>[] } }))} initialActiveId={sectionId} />
  </main>;
}
