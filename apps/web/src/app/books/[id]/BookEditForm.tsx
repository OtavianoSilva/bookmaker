"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function BookEditForm({ book }: { book: { id: string; title: string; subtitle: string | null; author: string; description: string | null; language: string } }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(formData: FormData) {
    setBusy(true); setMessage("");
    const response = await fetch(`/api/books/${book.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      title: formData.get("title"), subtitle: formData.get("subtitle") || null, author: formData.get("author"), description: formData.get("description") || null, language: formData.get("language"),
    }) });
    if (!response.ok) setMessage((await response.json()).error ?? "Não foi possível salvar os dados.");
    else { setMessage("Dados do livro salvos."); router.refresh(); }
    setBusy(false);
  }
  return <details className="book-edit"><summary>Editar informações do livro</summary><form action={save} className="create-form">
    <label htmlFor="edit-title">Título</label><input id="edit-title" name="title" defaultValue={book.title} maxLength={200} required />
    <label htmlFor="edit-subtitle">Subtítulo</label><input id="edit-subtitle" name="subtitle" defaultValue={book.subtitle ?? ""} maxLength={300} />
    <label htmlFor="edit-author">Autor</label><input id="edit-author" name="author" defaultValue={book.author} maxLength={200} required />
    <label htmlFor="edit-description">Descrição</label><textarea id="edit-description" name="description" defaultValue={book.description ?? ""} maxLength={5000} rows={3} />
    <label htmlFor="edit-language">Idioma</label><input id="edit-language" name="language" defaultValue={book.language} maxLength={20} required />
    <button className="primary-button" disabled={busy}>{busy ? "Salvando…" : "Salvar informações"}</button>{message && <p className="form-message" role="status">{message}</p>}
  </form></details>;
}
