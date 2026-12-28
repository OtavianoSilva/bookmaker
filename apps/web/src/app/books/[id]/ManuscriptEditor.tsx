"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { editorExtensions as extensions } from "@/editor/extensions";
import { validateBookDocument } from "@bookmaker/book-schema";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Document = { type: "doc"; content: Record<string, unknown>[] };
type Section = { id: string; type: string; title: string; position: number; revision: number; content: Document };
type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
type Draft = { content: Document; revision?: number; savedAt: string };
type Note = { id: string; text: string; from: number; to: number; quote: string };
type SnapshotKind = "AUTO" | "MANUAL" | "PRE_DELETE" | "PRE_RESTORE" | "CONFLICT";
const snapshotKinds: SnapshotKind[] = ["AUTO", "MANUAL", "PRE_DELETE", "PRE_RESTORE", "CONFLICT"];
type Version = { id: string; revision: number; createdAt: string; kind: SnapshotKind; label: string | null };
type VersionSection = { id: string; type: string; title: string; position: number; content: unknown };
const emptyDocument: Document = { type: "doc", content: [{ type: "paragraph" }] };
function readLocal(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function writeLocal(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* local storage is a recovery aid; server save continues */ } }
function removeLocal(key: string) { try { localStorage.removeItem(key); } catch { /* keep server save independent of local storage */ } }
const labels: Record<string, string> = { TITLE_PAGE: "Pré-textual", COPYRIGHT: "Pré-textual", DEDICATION: "Pré-textual", EPIGRAPH: "Pré-textual", TABLE_OF_CONTENTS: "Pré-textual", PART: "Corpo", CHAPTER: "Capítulo", SECTION: "Seção", EPILOGUE: "Pós-textual", ACKNOWLEDGMENTS: "Pós-textual", ABOUT_AUTHOR: "Pós-textual", APPENDIX: "Pós-textual" };


function collectNotes(document: Document): Note[] {
  const notes = new Map<string, Note>();
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    const node = value as { type?: string; text?: string; marks?: Array<{ type?: string; attrs?: { id?: string; text?: string } }>; content?: unknown[] };
    for (const mark of node.marks ?? []) {
      if (mark.type === "editorialNote" && mark.attrs?.id) {
        const id = mark.attrs.id;
        const current = notes.get(id);
        const snippet = node.text ?? "";
        notes.set(id, { id, text: mark.attrs.text ?? "", from: current?.from ?? 0, to: current?.to ?? 0, quote: `${current?.quote ?? ""}${snippet}` });
      }
    }
    for (const child of node.content ?? []) visit(child);
  }
  visit(document);
  return [...notes.values()];
}

function readableVersion(content: unknown): string {
  const textOf = (value: unknown): string => {
    if (!value || typeof value !== "object") return "";
    const node = value as { text?: unknown; content?: unknown[] };
    return `${typeof node.text === "string" ? node.text : ""}${(node.content ?? []).map(textOf).join("")}`;
  };
  if (!Array.isArray(content)) return "";
  return content.map((item) => {
    if (!item || typeof item !== "object") return "";
    const section = item as { title?: string; content?: unknown };
    return `${section.title ?? "Seção"}: ${textOf(section.content)}`;
  }).filter(Boolean).join("\n\n");
}
function parseVersionSections(value: unknown): VersionSection[] {
  if (!Array.isArray(value)) return [];
  const sections: VersionSection[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    if (!("id" in item) || !("type" in item) || !("title" in item) || !("position" in item) || !("content" in item)) continue;
    if (typeof item.id !== "string" || typeof item.type !== "string" || typeof item.title !== "string" || typeof item.position !== "number" || !("content" in item)) continue;
    sections.push({ id: item.id, type: item.type, title: item.title, position: item.position, content: item.content });
  }
  return sections;
}
function readableDocument(content: unknown): string {
  const visit = (value: unknown): string => {
    if (!value || typeof value !== "object") return "";
    const node = value as { type?: string; text?: unknown; content?: unknown[] };
    if (typeof node.text === "string") return node.text;
    const children = (node.content ?? []).map(visit).filter(Boolean);
    return node.type === "doc" ? children.join("\n\n") : children.join("");
  };
  return visit(content);
}

export function ManuscriptEditor({ bookId, initialSections, initialActiveId }: { bookId: string; initialSections: Section[]; initialActiveId: string }) {
  const router = useRouter();
  const [sections, setSections] = useState(initialSections);
  const [activeId, setActiveId] = useState(initialActiveId);
  const [state, setState] = useState<SaveState>("saved");
  const [message, setMessage] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [versionKind, setVersionKind] = useState<SnapshotKind | "">("");
  const [hasMoreVersions, setHasMoreVersions] = useState(false);
  const [versionTexts, setVersionTexts] = useState<Record<string, string>>({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sceneSymbol, setSceneSymbol] = useState<"asterisks-3" | "asterisk" | "em-dash" | "rule">("asterisks-3");
  const writingDocumentRef = useRef<HTMLElement>(null);
  const notesMarginRef = useRef<HTMLElement>(null);
  const notesListRef = useRef<HTMLDivElement>(null);
  const latestContent = useRef<Document>(initialSections.find(({ id }) => id === initialActiveId)?.content ?? emptyDocument);
  const latestBySection = useRef<Record<string, Document>>(Object.fromEntries(initialSections.map(({ id, content }) => [id, content])));
  const editsBySection = useRef<Record<string, number>>(Object.fromEntries(initialSections.map(({ id }) => [id, 0])));
  const confirmedEdits = useRef<Record<string, number>>(Object.fromEntries(initialSections.map(({ id }) => [id, 0])));
  const revisions = useRef<Record<string, number>>(Object.fromEntries(initialSections.map(({ id, revision }) => [id, revision])));
  const inFlight = useRef<Record<string, Promise<boolean>>>({});
  const titleSave = useRef<Promise<boolean> | null>(null);
  const [conflict, setConflict] = useState<{ sectionId: string; local: Document; remote: Document; revision: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeSection = sections.find(({ id }) => id === activeId);
  const notes = useMemo(() => collectNotes(latestContent.current), [state, activeId]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/books/${bookId}/design`, { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const value: unknown = await response.json();
      if (!active || !value || typeof value !== "object") return;
      const symbol = (value as { overrides?: { elements?: { sceneBreak?: { symbol?: unknown } } } }).overrides?.elements?.sceneBreak?.symbol;
      if (symbol === "asterisks-3" || symbol === "asterisk" || symbol === "em-dash" || symbol === "rule") setSceneSymbol(symbol);
    }).catch(() => { /* usa o padrão compartilhado pelos templates */ });
    return () => { active = false; };
  }, [bookId]);

  const loadVersions = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: "1", pageSize: "50" });
      if (versionKind) query.set("kind", versionKind);
      const response = await fetch(`/api/books/${bookId}/versions?${query}`, { cache: "no-store" });
      if (!response.ok) return;
      const items = await response.json() as Version[];
      setVersions(items);
      setHasMoreVersions(items.length === 50);
    } catch { /* histórico indisponível sem conexão */ }
  }, [bookId, versionKind]);

  useEffect(() => {
    if (initialActiveId !== activeId) {
      setSections(initialSections);
      setActiveId(initialActiveId);
    }
  }, [initialActiveId]);

  const save = useCallback(async (sectionId: string, content: Document, edit = editsBySection.current[sectionId] ?? 0): Promise<boolean> => {
    const pending = inFlight.current[sectionId];
    if (pending) {
      const succeeded = await pending;
      if (!succeeded) return false;
      if ((editsBySection.current[sectionId] ?? 0) > (confirmedEdits.current[sectionId] ?? 0)) return save(sectionId, latestBySection.current[sectionId] ?? content, editsBySection.current[sectionId]);
      return true;
    }
    let releaseFlight: () => void = () => undefined;
    const flight = new Promise<void>((resolve) => { releaseFlight = resolve; });
    inFlight.current[sectionId] = flight.then(() => true);
    setState("saving"); setMessage("");
    try {
      const response = await fetch(`/api/books/${bookId}/content`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sectionId, revision: revisions.current[sectionId] ?? 0, content }) });
      const result = await response.json().catch(() => ({})) as { error?: string; revision?: number; current?: { revision: number; content: Document } };
      if (response.status === 409 && result.current) {
        setConflict({ sectionId, local: latestBySection.current[sectionId] ?? content, remote: result.current.content, revision: result.current.revision });
        setState("conflict"); setMessage("Outra gravação alterou esta seção. Escolha qual versão manter.");
        releaseFlight(); delete inFlight.current[sectionId];
        return false;
      }
      if (!response.ok) throw new Error(result.error ?? "Erro ao salvar.");
      const nextRevision = result.revision ?? (revisions.current[sectionId] ?? 0) + 1;
      revisions.current[sectionId] = nextRevision;
      confirmedEdits.current[sectionId] = edit;
      setSections((current) => current.map((section) => section.id === sectionId ? { ...section, content, revision: nextRevision } : section));
      if ((editsBySection.current[sectionId] ?? 0) === edit) {
        removeLocal(`bookmaker:draft:${bookId}:${sectionId}`);
        setState("saved"); setMessage("Salvo no PostgreSQL.");
      }
      void loadVersions();
      releaseFlight(); delete inFlight.current[sectionId];
      if ((editsBySection.current[sectionId] ?? 0) > edit) return save(sectionId, latestBySection.current[sectionId] ?? content, editsBySection.current[sectionId]);
      return true;
    } catch (error) { setState("error"); setMessage(error instanceof Error ? error.message : "Falha ao salvar."); releaseFlight(); delete inFlight.current[sectionId]; return false; }
  }, [bookId, loadVersions]);

  async function resolveConflict(keep: "local" | "remote") {
    if (!conflict) return;
    const selected = keep === "local" ? conflict.local : conflict.remote;
    const archived = keep === "local" ? conflict.remote : conflict.local;
    const archiveResponse = await fetch(`/api/books/${bookId}/versions/archive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sectionId: conflict.sectionId, content: archived }) });
    if (!archiveResponse.ok) { setMessage("Não foi possível guardar a versão não escolhida no histórico do livro."); return; }
    await loadVersions();
    revisions.current[conflict.sectionId] = conflict.revision;
    latestContent.current = selected;
    latestBySection.current[conflict.sectionId] = selected;
    setSections((current) => current.map((section) => section.id === conflict.sectionId ? { ...section, content: selected, revision: conflict.revision } : section));
    setConflict(null);
    if (keep === "remote") {
      removeLocal(`bookmaker:draft:${bookId}:${conflict.sectionId}`);
      editor?.commands.setContent(selected, { emitUpdate: false });
      setState("saved"); setMessage("Versão do servidor mantida; a versão local foi guardada no histórico deste dispositivo.");
      return;
    }
    editsBySection.current[conflict.sectionId] = (editsBySection.current[conflict.sectionId] ?? 0) + 1;
    writeLocal(`bookmaker:draft:${bookId}:${conflict.sectionId}`, JSON.stringify({ content: selected, revision: conflict.revision, savedAt: new Date().toISOString() } satisfies Draft));
    editor?.commands.setContent(selected, { emitUpdate: false });
    setState("dirty"); setMessage("Versão local selecionada; sincronizando.");
    void save(conflict.sectionId, selected, editsBySection.current[conflict.sectionId]);
  }

  const editor = useEditor({
    extensions, content: activeSection?.content ?? emptyDocument, immediatelyRender: false,
    onUpdate({ editor: currentEditor }) {
      const section = sections.find(({ id }) => id === activeId);
      if (!section) return;
      const content = currentEditor.getJSON() as Document;
      latestContent.current = content;
      latestBySection.current[section.id] = content;
      editsBySection.current[section.id] = (editsBySection.current[section.id] ?? 0) + 1;
      writeLocal(`bookmaker:draft:${bookId}:${section.id}`, JSON.stringify({ content, revision: revisions.current[section.id] ?? section.revision, savedAt: new Date().toISOString() } satisfies Draft));
      setState("dirty"); setMessage("Rascunho guardado neste dispositivo; aguardando envio.");
      if (timer.current) clearTimeout(timer.current);
      const edit = editsBySection.current[section.id];
      timer.current = setTimeout(() => void save(section.id, content, edit), 1200);
    },
  });

  useEffect(() => { void loadVersions(); }, [loadVersions]);
  useLayoutEffect(() => {
    if (!editor || notes.length === 0) return;
    const writing = writingDocumentRef.current;
    const panel = notesMarginRef.current;
    const list = notesListRef.current;
    if (!writing || !panel || !list) return;
    let frame = 0;
    const sync = () => {
      frame = 0;
      const scrollerRect = writing.getBoundingClientRect();
      const panelTop = panel.getBoundingClientRect().top - scrollerRect.top + writing.scrollTop;
      const anchors = new Map<string, HTMLElement>();
      for (const anchor of editor.view.dom.querySelectorAll<HTMLElement>("[data-editorial-note]")) {
        const id = anchor.dataset.editorialNote;
        if (id && !anchors.has(id)) anchors.set(id, anchor);
      }
      const cards = new Map<string, HTMLElement>();
      for (const card of list.querySelectorAll<HTMLElement>("[data-note-id]")) {
        const id = card.dataset.noteId;
        if (id) cards.set(id, card);
      }
      const heading = panel.querySelector<HTMLElement>(".writing-panel-heading");
      let nextTop = (heading?.offsetHeight ?? 0) + 12;
      for (const note of notes) {
        const card = cards.get(note.id);
        if (!card) continue;
        const anchor = anchors.get(note.id);
        const targetTop = anchor
          ? anchor.getBoundingClientRect().top - scrollerRect.top + writing.scrollTop - panelTop
          : nextTop;
        const top = Math.max(targetTop, nextTop);
        card.style.top = `${top}px`;
        nextTop = top + card.getBoundingClientRect().height + 12;
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    const resizeObserver = new ResizeObserver(schedule);
    const observedBlocks = new Set<Element>();
    const observeBlocks = () => {
      const currentBlocks = new Set(Array.from(editor.view.dom.children));
      for (const block of observedBlocks) {
        if (!currentBlocks.has(block)) {
          resizeObserver.unobserve(block);
          observedBlocks.delete(block);
        }
      }
      for (const block of currentBlocks) {
        if (!observedBlocks.has(block)) {
          resizeObserver.observe(block);
          observedBlocks.add(block);
        }
      }
    };
    resizeObserver.observe(writing);
    resizeObserver.observe(editor.view.dom);
    for (const card of list.querySelectorAll<HTMLElement>("[data-note-id]")) resizeObserver.observe(card);
    observeBlocks();
    const mutationObserver = new MutationObserver(() => {
      observeBlocks();
      schedule();
    });
    mutationObserver.observe(editor.view.dom, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-editorial-note"],
    });
    const syncMobileScroll = () => list.style.setProperty("--notes-scroll-top", `${writing.scrollTop}px`);
    syncMobileScroll();
    writing.addEventListener("scroll", syncMobileScroll, { passive: true });
    window.addEventListener("resize", schedule);
    sync();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      writing.removeEventListener("scroll", syncMobileScroll);
      window.removeEventListener("resize", schedule);
    };
  }, [editor, notes]);
  useEffect(() => {
    document.querySelector<HTMLElement>("[data-testid='document-scroll-column']")?.scrollTo({ top: 0 });
  }, [activeId]);
  useEffect(() => {
    if (!editor || !activeSection) return;
    const raw = readLocal(`bookmaker:draft:${bookId}:${activeSection.id}`);
    if (raw) {
      try {
        const draft = JSON.parse(raw) as Draft;
        if (JSON.stringify(draft.content) !== JSON.stringify(activeSection.content)) {
          const readableDraft = validateBookDocument(draft.content, "tolerant").data ?? emptyDocument;
          latestContent.current = draft.content; latestBySection.current[activeSection.id] = draft.content; editor.commands.setContent(readableDraft, { emitUpdate: false });
          if (typeof draft.revision === "number" && draft.revision === activeSection.revision) {
            setState("error"); setMessage("Rascunho local recuperado. Tente salvar para sincronizar.");
          } else {
            setConflict({ sectionId: activeSection.id, local: draft.content, remote: activeSection.content, revision: activeSection.revision });
            setState("conflict"); setMessage("Este rascunho não tem revisão base. Compare as duas versões antes de continuar.");
          }
          return;
        }
      } catch { setState("error"); setMessage("Há um rascunho local que não pôde ser lido. Ele foi preservado neste dispositivo."); return; }
    }
    latestContent.current = activeSection.content; latestBySection.current[activeSection.id] = activeSection.content; editor.commands.setContent(activeSection.content, { emitUpdate: false }); setState("saved"); setMessage("");
  }, [editor, activeId, bookId]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (state === "dirty" || state === "saving" || state === "error") { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  async function switchSection(sectionId: string) {
    if (timer.current) clearTimeout(timer.current);
    if (titleSave.current && !await titleSave.current) return;
    if (state === "conflict") return;
    if ((state === "dirty" || state === "error" || state === "saving") && !await save(activeId, latestContent.current, editsBySection.current[activeId] ?? 0)) return;
    router.push(`/books/${bookId}/write/${sectionId}`);
  }
  async function addChapter() {
    if (creating) return;
    const title = window.prompt("Título do novo capítulo")?.trim();
    if (!title) return;
    setCreating(true);
    try {
      const response = await fetch(`/api/books/${bookId}/sections`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "CHAPTER", title, position: sections.length, content: emptyDocument }) });
      if (response.ok) { const section = await response.json() as Section; setSections((current) => [...current, section]); await switchSection(section.id); }
      else { const result = await response.json().catch(() => ({})) as { error?: string }; setMessage(result.error ?? "Não foi possível adicionar o capítulo. Tente novamente."); }
    } catch { setMessage("Não foi possível adicionar o capítulo. Verifique sua conexão e tente novamente."); }
    finally { setCreating(false); }
  }
  async function renameChapter(title: string) {
    const cleanTitle = title.trim();
    if (!activeSection || !cleanTitle || cleanTitle === activeSection.title) return;
    const sectionId = activeId;
    writeLocal(`bookmaker:title-draft:${bookId}:${sectionId}`, cleanTitle);
    titleSave.current = fetch(`/api/books/${bookId}/sections/${sectionId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: cleanTitle }) }).then(async (response) => {
      if (!response.ok) throw new Error("Não foi possível salvar o título do capítulo.");
      const result = await response.json() as { revision: number };
      revisions.current[sectionId] = result.revision;
      setSections((current) => current.map((item) => item.id === sectionId ? { ...item, title: cleanTitle, revision: result.revision } : item));
      removeLocal(`bookmaker:title-draft:${bookId}:${sectionId}`);
      return true;
    }).catch((error: unknown) => {
      setState("error"); setMessage(error instanceof Error ? error.message : "Falha ao salvar o título.");
      return false;
    });
    await titleSave.current;
  }
  function noteRange(id: string) {
    if (!editor) return null;
    let from = -1, to = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.marks.some((mark) => mark.type.name === "editorialNote" && mark.attrs.id === id)) { if (from < 0) from = pos; to = pos + node.nodeSize; }
    });
    return from < 0 ? null : { from, to };
  }
  function addNote() {
    if (!editor || editor.state.selection.empty) { setMessage("Selecione um trecho do texto para ancorar a nota."); return; }
    const text = window.prompt("Nota editorial");
    if (!text?.trim()) return;
    editor.chain().focus().setMark("editorialNote", { id: crypto.randomUUID(), text: text.trim() }).run();
  }
  function editNote(note: Note) {
    const range = noteRange(note.id); if (!range || !editor) return;
    const text = window.prompt("Editar nota", note.text); if (text === null) return;
    editor.chain().focus().setTextSelection(range).setMark("editorialNote", { id: note.id, text: text.trim() }).run();
  }
  function removeNote(note: Note) {
    const range = noteRange(note.id); if (!range || !editor || !window.confirm("Excluir esta nota editorial?")) return;
    editor.chain().focus().setTextSelection(range).unsetMark("editorialNote").run();
  }
  async function loadVersionText(snapshotId: string) {
    if (versionTexts[snapshotId]) return;
    const response = await fetch(`/api/books/${bookId}/versions/${snapshotId}`, { cache: "no-store" });
    if (!response.ok) { setVersionTexts((current) => ({ ...current, [snapshotId]: "Não foi possível carregar esta versão." })); return; }
    const result = await response.json() as { content: unknown };
    setVersionTexts((current) => ({ ...current, [snapshotId]: readableVersion(result.content) }));
  }
  async function loadMoreVersions() {
    const page = Math.floor(versions.length / 50) + 1;
    const query = new URLSearchParams({ page: String(page), pageSize: "50" });
    if (versionKind) query.set("kind", versionKind);
    const response = await fetch(`/api/books/${bookId}/versions?${query}`, { cache: "no-store" });
    if (!response.ok) return;
    const items = await response.json() as Version[];
    setVersions((current) => [...current, ...items]);
    setHasMoreVersions(items.length === 50);
  }
  async function createManualVersion() {
    if (conflict) { setMessage("Resolva o conflito antes de criar um ponto de restauração."); return; }
    const label = window.prompt("Nome opcional do ponto de restauração", "");
    if (label === null) return;
    if (titleSave.current && !await titleSave.current) return;
    if ((state === "dirty" || state === "saving" || state === "error") && !await save(activeId, latestContent.current)) return;
    const response = await fetch(`/api/books/${bookId}/versions/manual`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(label.trim() ? { label: label.trim() } : {}) });
    if (!response.ok) { const result = await response.json() as { error?: string }; setMessage(result.error ?? "Não foi possível criar o ponto de restauração."); return; }
    setMessage("Ponto de restauração criado.");
    await loadVersions();
  }
  async function recoverVersion(snapshotId: string, sectionId?: string) {
    if (conflict) { setMessage("Resolva o conflito antes de recuperar uma versão."); return; }
    if (state === "dirty" || state === "saving" || state === "error") { setMessage("Sincronize ou resolva o rascunho local antes de recuperar uma versão."); return; }
    const detailsResponse = await fetch(`/api/books/${bookId}/versions/${snapshotId}`, { cache: "no-store" });
    if (!detailsResponse.ok) { setMessage("Não foi possível ler o resumo desta versão."); return; }
    const details = await detailsResponse.json() as { content: unknown };
    const saved = parseVersionSections(details.content);
    const currentById = new Map(sections.map((section) => [section.id, section]));
    const targetSaved = sectionId ? saved.filter((section) => section.id === sectionId) : saved;
    const changed = targetSaved.filter((item) => {
      const current = currentById.get(item.id);
      return !current || current.title !== item.title || current.type !== item.type || current.position !== item.position || JSON.stringify(current.content) !== JSON.stringify(item.content);
    }).length;
    const missing = targetSaved.filter((item) => !currentById.has(item.id)).length;
    const added = sectionId ? 0 : sections.filter((section) => !saved.some((item) => item.id === section.id)).length;
    const scope = sectionId ? "esta seção" : "o livro";
    const summary = `Restaurar ${scope}? ${changed - missing} existente(s) mudarão, ${missing} seção(ões) excluída(s) serão recriadas e ${added} seção(ões) novas serão preservadas. O estado atual será guardado como PRE_RESTORE.`;
    if (!window.confirm(summary)) return;
    if (timer.current) clearTimeout(timer.current);
    const response = await fetch(`/api/books/${bookId}/versions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ snapshotId, ...(sectionId ? { sectionId } : {}) }) });
    if (!response.ok) { const result = await response.json(); setMessage(result.error ?? "Não foi possível recuperar a versão."); return; }
    const fresh = await fetch(`/api/books/${bookId}`, { cache: "no-store" }).then((result) => result.json());
    const nextSections = fresh.sections as Section[]; setSections(nextSections);
    for (const section of nextSections) revisions.current[section.id] = section.revision;
    const active = nextSections.find(({ id }) => id === activeId);
    if (active && editor) { latestContent.current = active.content; latestBySection.current[active.id] = active.content; editor.commands.setContent(active.content, { emitUpdate: false }); }
    setMessage("Versão recuperada e estado anterior preservado no histórico."); setState("saved"); void loadVersions();
  }
  function addLink() { const href = window.prompt("Endereço do link (https:// ou mailto:)"); if (href) editor?.chain().focus().extendMarkRange("link").setLink({ href }).run(); }

  if (!activeSection) return null;
  return <div className={`writing-layout ${sidebarOpen ? "sidebar-open" : ""} ${notesOpen ? "notes-open" : ""}`} data-testid="writing-layout">
    <aside className="manuscript-nav" data-testid="chapter-navigation" aria-label="Navegação do manuscrito">
      <div className="writing-panel-heading"><span className="eyebrow">MANUSCRITO</span><span className="nav-count">{sections.length}</span></div>
      <nav className="manuscript-nav-list">{sections.map((section, index) => <button type="button" key={section.id} className={`manuscript-nav-item ${section.id === activeId ? "is-current" : ""}`} aria-current={section.id === activeId ? "page" : undefined} onClick={() => void switchSection(section.id)}><span className="nav-index">{String(index + 1).padStart(2, "0")}</span><span className="nav-copy"><small>{labels[section.type] ?? section.type}</small><strong>{section.title}</strong></span></button>)}</nav>
      <button type="button" className="add-chapter-button" disabled={creating} onClick={() => void addChapter()}>{creating ? "Criando…" : "+ Novo capítulo"}</button>
    </aside>
    <section className="writing-document" ref={writingDocumentRef} data-testid="document-scroll-column" aria-label="Editor do manuscrito">
      <div className="writing-document-content">
      <div className="writing-document-top"><button type="button" className="mobile-panel-toggle" data-testid="chapter-panel-toggle" onClick={() => setSidebarOpen((open) => !open)}>☰ Capítulos</button><span className={`save-indicator save-${state}`} role="status" aria-live="polite">{state === "saving" ? "Salvando…" : state === "saved" ? "Salvo" : state === "dirty" ? "Alterações pendentes" : state === "conflict" ? "Conflito de versões" : "Erro ao salvar"}</span><button type="button" className="mobile-panel-toggle" data-testid="notes-panel-toggle" onClick={() => setNotesOpen((open) => !open)}>Notas {notes.length ? `(${notes.length})` : ""}</button></div>
      {(activeSection.type === "TITLE_PAGE" || activeSection.type === "TABLE_OF_CONTENTS") && <aside className="generated-content-notice" data-testid="generated-content-notice" role="note"><strong>Gerado automaticamente</strong><span>{activeSection.type === "TITLE_PAGE" ? "A folha de rosto é formada pelos metadados do livro." : "O sumário é formado pelos títulos dos capítulos."}</span></aside>}
      <div className="editor-toolbar" data-testid="editor-toolbar" role="toolbar" aria-label="Formatação do texto">
        <div className="toolbar-group"><button type="button" title="Desfazer" aria-label="Desfazer" disabled={!editor} onClick={() => editor?.chain().focus().undo().run()}>↶</button><button type="button" title="Refazer" aria-label="Refazer" disabled={!editor} onClick={() => editor?.chain().focus().redo().run()}>↷</button></div>
        <span className="toolbar-divider" />
        <div className="toolbar-group"><button type="button" title="Parágrafo" aria-label="Parágrafo" className={editor?.isActive("paragraph") ? "is-active" : ""} onClick={() => editor?.chain().focus().setParagraph().run()}>¶</button><button type="button" title="Título" aria-label="Título" className={editor?.isActive("heading", { level: 2 }) ? "is-active" : ""} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H₂</button><button type="button" title="Subtítulo" aria-label="Subtítulo" onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>H₃</button></div>
        <span className="toolbar-divider" />
        <div className="toolbar-group"><button type="button" title="Negrito" aria-label="Negrito" className={editor?.isActive("bold") ? "is-active" : ""} onClick={() => editor?.chain().focus().toggleBold().run()}><strong>N</strong></button><button type="button" title="Itálico" aria-label="Itálico" className={editor?.isActive("italic") ? "is-active" : ""} onClick={() => editor?.chain().focus().toggleItalic().run()}><em>I</em></button><button type="button" title="Sublinhado" aria-label="Sublinhado" className={editor?.isActive("underline") ? "is-active" : ""} onClick={() => editor?.chain().focus().toggleUnderline().run()}><u>S</u></button><button type="button" title="Tachado" aria-label="Tachado" className={editor?.isActive("strike") ? "is-active" : ""} onClick={() => editor?.chain().focus().toggleStrike().run()}><s>T</s></button></div>
        <span className="toolbar-divider" />
        <div className="toolbar-group"><button type="button" title="Citação" aria-label="Citação" onClick={() => editor?.chain().focus().toggleBlockquote().run()}>❝</button><button type="button" title="Lista com marcadores" aria-label="Lista com marcadores" onClick={() => editor?.chain().focus().toggleBulletList().run()}>•≡</button><button type="button" title="Lista numerada" aria-label="Lista numerada" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1≡</button><button type="button" title="Inserir link" aria-label="Inserir link" onClick={addLink}>↗</button><button type="button" title="Inserir imagem" aria-label="Inserir imagem" onClick={() => { const src = window.prompt("Endereço HTTPS da imagem"); if (src && /^https:\/\//i.test(src)) editor?.chain().focus().setImage({ src, alt: "" }).run(); }}>▧</button><button type="button" title="Separador de cena" aria-label="Separador de cena" data-testid="insert-scene-break" onClick={() => editor?.chain().focus().insertContent({ type: "sceneBreak" }).run()}>{sceneSymbol === "rule" ? "―" : sceneSymbol === "asterisk" ? "*" : sceneSymbol === "em-dash" ? "—" : "* * *"}</button><button type="button" title="Inserir nota na seleção" aria-label="Inserir nota na seleção" onClick={addNote}>▤</button><button type="button" title="Inserir nota de rodapé" aria-label="Inserir nota de rodapé" onClick={() => { const text = window.prompt("Texto da nota de rodapé"); if (text) editor?.chain().focus().insertContent({ type: "footnote", attrs: { text } }).run(); }}>¹</button></div>
      </div>
      <article className="writing-page" data-scene-symbol={sceneSymbol}><input className="document-title" aria-label="Título do capítulo" key={activeSection.id} defaultValue={readLocal(`bookmaker:title-draft:${bookId}:${activeSection.id}`) ?? activeSection.title} onBlur={(event) => void renameChapter(event.currentTarget.value)} /><EditorContent editor={editor} className="tiptap-surface" aria-label="Conteúdo do manuscrito" data-testid="manuscript-content" /></article>
      <div className="editor-footer"><p className={state === "error" || state === "conflict" ? "save-error" : "form-message"} role={state === "error" || state === "conflict" ? "alert" : "status"}>{message || "O conteúdo é salvo automaticamente após uma pausa na escrita."}</p><button type="button" className="secondary-button" disabled={state === "saving" || state === "saved" || state === "conflict"} onClick={() => void save(activeId, latestContent.current)}>Salvar agora</button></div>
      {conflict?.sectionId === activeId && <section className="save-conflict" aria-label="Conflito entre versões"><h2>Escolha o texto que será mantido</h2><p><strong>Seu rascunho:</strong> {readableDocument(conflict.local)}</p><p><strong>Versão salva no servidor:</strong> {readableDocument(conflict.remote)}</p><button type="button" onClick={() => void resolveConflict("local")}>Manter meu rascunho</button><button type="button" onClick={() => void resolveConflict("remote")}>Manter versão do servidor</button></section>}
      <div className="version-history-controls"><button type="button" className="secondary-button" disabled={state === "conflict"} onClick={() => void createManualVersion()}>Criar ponto de restauração</button><label>Tipo de versão <select aria-label="Filtrar tipo de versão" value={versionKind} onChange={(event) => setVersionKind(snapshotKinds.find((kind) => kind === event.currentTarget.value) ?? "")}><option value="">Todos</option><option value="AUTO">Automática</option><option value="MANUAL">Manual</option><option value="PRE_DELETE">Antes de excluir</option><option value="PRE_RESTORE">Antes de restaurar</option><option value="CONFLICT">Conflito</option></select></label></div>
      <details className="version-history"><summary>Versões anteriores ({versions.length})</summary>{versions.length === 0 ? <p className="muted">As versões aparecem após o primeiro salvamento de conteúdo.</p> : <ol>{versions.map((version) => <li key={version.id}><span>Versão {version.revision} · {version.kind}{version.label ? ` · ${version.label}` : ""} · {new Date(version.createdAt).toLocaleString("pt-BR")}</span><div><button type="button" onClick={() => void recoverVersion(version.id)}>Recuperar</button><button type="button" onClick={() => void recoverVersion(version.id, activeId)}>Só esta seção</button></div></li>)}</ol>}{hasMoreVersions && <button type="button" onClick={() => void loadMoreVersions()}>Carregar mais versões</button>}</details>
      <section aria-label="Textos do histórico">{versions.map((version) => <details key={`text-${version.id}`} onToggle={(event) => { if (event.currentTarget.open) void loadVersionText(version.id); }}><summary>Texto da versão {version.revision}</summary><pre>{versionTexts[version.id] ?? "Abra para carregar o texto desta versão."}</pre></details>)}</section>
      </div>
    <aside className="notes-margin" ref={notesMarginRef} aria-label="Notas editoriais">
      <div className="writing-panel-heading"><span className="eyebrow">NOTAS</span><span className="nav-count">{notes.length}</span></div>
      {notes.length === 0 ? <p className="notes-empty">Selecione um trecho e use <strong>Inserir nota</strong> para criar uma referência editorial.</p> : <div className="notes-list" ref={notesListRef} data-testid="editorial-notes-layer">{notes.map((note, index) => <article className="note-card" key={note.id} data-testid="editorial-note-card" data-note-id={note.id}><span className="note-number">{String(index + 1).padStart(2, "0")}</span><p className="note-quote">“{note.quote}”</p><p className="note-body">{note.text}</p><div className="note-actions"><button type="button" onClick={() => editNote(note)}>Editar</button><button type="button" onClick={() => removeNote(note)}>Excluir</button></div></article>)}</div>}
      <button type="button" className="add-note-side" onClick={addNote}>＋ Nota no trecho selecionado</button>
    </aside>
    </section>
    {(sidebarOpen || notesOpen) && <button aria-label="Fechar painel" className="writing-scrim" data-testid="writing-scrim" onClick={() => { setSidebarOpen(false); setNotesOpen(false); }} />}
  </div>;
}
