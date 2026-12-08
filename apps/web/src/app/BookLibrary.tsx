"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Book = {
  id: string; title: string; subtitle: string | null; author: string; description: string | null;
  updatedAt: string; sections: { type: string }[];
};

export function BookLibrary() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    const response = await fetch("/api/books");
    if (!response.ok) setError("Não foi possível carregar sua biblioteca.");
    else setBooks(await response.json());
    setLoading(false);
  }

  useEffect(() => { void refresh(); }, []);

  async function createBook(formData: FormData) {
    setBusy(true); setError("");
    const response = await fetch("/api/books", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: formData.get("title"), author: formData.get("author") }),
    });
    if (!response.ok) setError((await response.json()).error ?? "Não foi possível criar o livro.");
    else { (document.querySelector("form") as HTMLFormElement | null)?.reset(); await refresh(); }
    setBusy(false);
  }

  async function deleteBook(book: Book) {
    if (!window.confirm(`Excluir “${book.title}” e todo o conteúdo?`)) return;
    const response = await fetch(`/api/books/${book.id}`, { method: "DELETE" });
    if (!response.ok) setError("Não foi possível excluir o livro.");
    else await refresh();
  }

  return (
    <div className="library-layout">
      <section className="library-main">
        <div className="section-heading"><div><p className="eyebrow">SEU ACERVO</p><h1>Biblioteca</h1></div><span className="book-count">{books.length} {books.length === 1 ? "livro" : "livros"}</span></div>
        {error && <p className="notice" role="alert">{error}</p>}
        {loading ? <p className="muted">Carregando biblioteca…</p> : books.length === 0 ? (
          <div className="empty-state"><span className="empty-mark">✳</span><h2>Seu próximo livro começa aqui.</h2><p>Crie um projeto para organizar suas ideias e capítulos.</p></div>
        ) : (
          <div className="book-grid">{books.map((book) => {
            const chapters = book.sections.filter(({ type }) => type === "CHAPTER").length;
            return <article className="book-card" key={book.id}>
              <Link className="book-cover" href={`/books/${book.id}`} aria-label={`Abrir ${book.title}`}><span>BOOKMAKER</span><strong>{book.title}</strong><i>{book.author}</i></Link>
              <div className="book-card-copy"><Link href={`/books/${book.id}`} className="book-title">{book.title}</Link>{book.subtitle && <p className="book-subtitle">{book.subtitle}</p>}
                <div className="book-meta"><span>{chapters} {chapters === 1 ? "capítulo" : "capítulos"}</span><time dateTime={book.updatedAt}>Atualizado em {new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(book.updatedAt))}</time></div>
                <button className="text-button" onClick={() => void deleteBook(book)} type="button">Excluir livro</button>
              </div>
            </article>;
          })}</div>
        )}
      </section>
      <aside className="create-panel"><p className="eyebrow">NOVO PROJETO</p><h2>Uma página em branco, muitas possibilidades.</h2><p className="muted">Comece pelo título. Você pode completar os detalhes depois.</p>
        <form action={createBook} className="create-form"><label htmlFor="title">Título do livro</label><input id="title" name="title" maxLength={200} placeholder="Ex.: A Casa entre as Árvores" required />
          <label htmlFor="author">Nome do autor</label><input id="author" name="author" maxLength={200} placeholder="Como aparecerá no livro" required />
          <button className="primary-button" disabled={busy}>{busy ? "Criando…" : "Criar livro"}<span aria-hidden="true">↗</span></button>
        </form>
      </aside>
    </div>
  );
}
