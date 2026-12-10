"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ExportStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
type ExportItem = {
  id: string;
  status: ExportStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  errorMessage: string | null;
  downloadUrl: string | null;
};
const statusLabels: Record<ExportStatus, string> = {
  QUEUED: "Na fila",
  RUNNING: "Gerando PDF",
  SUCCEEDED: "Concluída",
  FAILED: "Falhou",
};

export function ExportPanel({ bookId }: { bookId: string }) {
  const [exports, setExports] = useState<ExportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const requestInFlight = useRef(false);
  const historyInFlight = useRef(false);
  const hasActiveExport = exports.some(({ status }) => status === "QUEUED" || status === "RUNNING");

  const loadHistory = useCallback(async (silent = false) => {
    if (historyInFlight.current) return;
    historyInFlight.current = true;
    try {
      const response = await fetch(`/api/books/${bookId}/exports?page=1&pageSize=50`, { cache: "no-store" });
      if (!response.ok) throw new Error("Não foi possível carregar o histórico de exportações.");
      setExports(await response.json() as ExportItem[]);
      setError("");
    } catch {
      if (!silent) setError("Não foi possível carregar o histórico. Tente novamente.");
    } finally {
      historyInFlight.current = false;
      setLoading(false);
    }
  }, [bookId]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);
  useEffect(() => {
    if (!hasActiveExport) return;
    const timer = setInterval(() => { void loadHistory(true); }, 1_500);
    return () => clearInterval(timer);
  }, [hasActiveExport, loadHistory]);

  async function requestExport() {
    if (requestInFlight.current || hasActiveExport) return;
    requestInFlight.current = true;
    setRequesting(true);
    setError("");
    try {
      const response = await fetch(`/api/books/${bookId}/exports`, { method: "POST" });
      const result = await response.json().catch(() => ({})) as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error ?? "Não foi possível solicitar o PDF.");
      setExports((current) => [{
        id: result.id!, status: "QUEUED", createdAt: new Date().toISOString(), startedAt: null,
        finishedAt: null, errorMessage: null, downloadUrl: null,
      }, ...current.filter(({ id }) => id !== result.id)]);
      void loadHistory(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível solicitar o PDF.");
    } finally {
      requestInFlight.current = false;
      setRequesting(false);
    }
  }

  return <section className="export-panel" aria-labelledby="export-panel-title" data-testid="export-panel">
    <div className="export-panel-heading">
      <div><p className="eyebrow">PUBLICAÇÃO</p><h2 id="export-panel-title">Exportações em PDF</h2></div>
      <button className="primary-button export-request-button" type="button" data-testid="export-request" onClick={requestExport} disabled={loading || requesting || hasActiveExport}>
        {requesting ? "Solicitando…" : hasActiveExport ? "Exportação em andamento" : "Gerar PDF"}
      </button>
    </div>
    {error && <p className="export-message export-error" role="alert" data-testid="export-error">{error}</p>}
    {loading ? <p className="muted" data-testid="export-loading">Carregando histórico…</p> : exports.length === 0 ?
      <p className="export-empty" data-testid="export-empty">Nenhuma exportação foi solicitada.</p> :
      <ol className="export-list" data-testid="export-history">{exports.map((item) => <li className="export-item" key={item.id} data-testid="export-item">
        <div className="export-item-main">
          <span className={`export-state export-state-${item.status.toLowerCase()}`} data-testid="export-status">{statusLabels[item.status]}</span>
          <time dateTime={item.createdAt}>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}</time>
        </div>
        {item.status === "FAILED" && <p className="export-message">{item.errorMessage ?? "A exportação não pôde ser concluída."}</p>}
        {(item.status === "QUEUED" || item.status === "RUNNING") && <p className="export-message">O PDF será atualizado assim que a geração terminar.</p>}
        {item.status === "SUCCEEDED" && item.downloadUrl && <a className="export-download" data-testid="export-download" href={item.downloadUrl} download>Baixar PDF</a>}
      </li>)}</ol>}
  </section>;
}
