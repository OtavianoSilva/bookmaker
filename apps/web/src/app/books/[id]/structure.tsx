"use client";

import { useState } from "react";
import Link from "next/link";

type Section = { id: string; type: string; title: string; position: number; content: { type: "doc"; content: Record<string, unknown>[] } };
const labels: Record<string, string> = {
  TITLE_PAGE: "Folha de rosto", COPYRIGHT: "Direitos autorais", DEDICATION: "Dedicatória", EPIGRAPH: "Epígrafe", TABLE_OF_CONTENTS: "Sumário", PART: "Parte", CHAPTER: "Capítulo", SECTION: "Seção", EPILOGUE: "Epílogo", ACKNOWLEDGMENTS: "Agradecimentos", ABOUT_AUTHOR: "Sobre o autor", APPENDIX: "Apêndice",
};

export function BookStructure({ bookId, initialSections }: { bookId: string; initialSections: Section[] }) {
  const [sections, setSections] = useState(initialSections);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function addSection(formData: FormData) {
    setBusy(true); setError("");
    const response = await fetch(`/api/books/${bookId}/sections`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      type: formData.get("type"), title: formData.get("title"), position: sections.length, content: { type: "doc", content: [] },
    }) });
    if (!response.ok) setError((await response.json()).error ?? "Não foi possível adicionar o elemento.");
    else { const created = await response.json(); setSections((current) => [...current, created]); (document.querySelector(".section-form") as HTMLFormElement | null)?.reset(); }
    setBusy(false);
  }

  async function move(index: number, offset: number) {
    const previous = sections;
    const next = [...sections];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    const ordered = next.map((section, position) => ({ ...section, position }));
    setSections(ordered);
    const response = await fetch(`/api/books/${bookId}/sections`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: ordered.map(({ id }) => id) }) });
    if (!response.ok) { setError("Não foi possível salvar a nova ordem."); setSections(previous); }
  }

  async function rename(section: Section) {
    const title = window.prompt("Nome do elemento editorial", section.title)?.trim();
    if (!title || title === section.title) return;
    const response = await fetch(`/api/books/${bookId}/sections/${section.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
    if (!response.ok) setError("Não foi possível renomear o elemento.");
    else setSections((current) => current.map((item) => item.id === section.id ? { ...item, title } : item));
  }

  async function remove(section: Section) {
    if (!window.confirm(`Remover “${section.title}” do manuscrito?`)) return;
    const response = await fetch(`/api/books/${bookId}/sections/${section.id}`, { method: "DELETE" });
    if (!response.ok) setError("Não foi possível remover o elemento.");
    else setSections((current) => current.filter(({ id }) => id !== section.id).map((item, position) => ({ ...item, position })));
  }

  return <section className="structure-layout">
    <div className="structure-list"><div className="section-heading"><div><p className="eyebrow">MANUSCRITO</p><h2>Estrutura editorial</h2></div><span className="book-count">{sections.length} elementos</span></div>
      <p className="muted">Organize os elementos que compõem esta edição.</p>{error && <p className="notice" role="alert">{error}</p>}
      {sections.length === 0 ? <div className="empty-state compact"><h3>O manuscrito está vazio.</h3><p>Adicione a folha de rosto, uma parte ou seu primeiro capítulo.</p></div> : <ol className="section-list">{sections.map((section, index) => <li className="section-row" key={section.id}>
        <span className="section-number">{String(index + 1).padStart(2, "0")}</span><div className="section-info"><span className="section-kind">{labels[section.type] ?? section.type}</span><Link className="section-title-link" href={`/books/${bookId}/write/${section.id}`} aria-label={`Abrir editor: ${section.title}`}><strong>{section.title}</strong></Link></div>
        <div className="section-actions"><button type="button" aria-label="Mover para cima" disabled={index === 0} onClick={() => void move(index, -1)}>↑</button><button type="button" aria-label="Mover para baixo" disabled={index === sections.length - 1} onClick={() => void move(index, 1)}>↓</button><button type="button" aria-label={`Renomear ${section.title}`} onClick={() => void rename(section)}>Editar</button><button className="remove-action" type="button" aria-label={`Remover ${section.title}`} onClick={() => void remove(section)}>×</button></div>
      </li>)}</ol>}
    </div>
    <aside className="create-panel add-section-panel"><p className="eyebrow">ADICIONAR AO LIVRO</p><h2>Próximo elemento</h2><p className="muted">Escolha um tipo e dê um nome para continuar a estrutura.</p>
      <form action={addSection} className="create-form section-form"><label htmlFor="section-type">Tipo editorial</label><select id="section-type" name="type" defaultValue="CHAPTER">{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <label htmlFor="section-title">Título</label><input id="section-title" name="title" maxLength={200} placeholder="Ex.: O primeiro encontro" required />
        <button className="primary-button" disabled={busy}>{busy ? "Adicionando…" : "Adicionar elemento"}<span aria-hidden="true">＋</span></button>
      </form>
    </aside>
  </section>;
}
