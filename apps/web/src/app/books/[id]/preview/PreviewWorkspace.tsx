"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildViewerIframeUrl,
  fetchPreviewWithTimeout,
  formatPreviewCreationError,
  formatPreviewSessionError,
  formatRemainingTime,
  PreviewRequestTimeoutError,
  toPreviewSessionData,
  type PreviewCreatedResponse,
  type PreviewRenewedResponse,
  type PreviewSessionData,
} from "./preview-client";

type Props = {
  book: {
    id: string;
    title: string;
    author: string;
    sectionCount: number;
    templateName: string;
    formatLabel: string;
    formatWidthMm: number;
    formatHeightMm: number;
  };
  viewerOrigin: string;
};

type LifecycleState = "idle" | "creating" | "active" | "expired" | "revoked" | "error";
type ViewerState = "idle" | "loading" | "loaded" | "error";

const VIEWER_CHECK_TIMEOUT_MS = 5_000;
const SESSION_CREATE_TIMEOUT_MS = 65_000;
const SESSION_ACTION_TIMEOUT_MS = 10_000;
const VIEWER_LOAD_TIMEOUT_MS = 30_000;

export function PreviewWorkspace({ book, viewerOrigin }: Props) {
  const [lifecycle, setLifecycle] = useState<LifecycleState>("idle");
  const [session, setSession] = useState<PreviewSessionData | null>(null);
  const [viewerState, setViewerState] = useState<ViewerState>("idle");
  const [viewerError, setViewerError] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [remainingLabel, setRemainingLabel] = useState("");
  const [renewing, setRenewing] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [viewerReload, setViewerReload] = useState(0);
  const [viewerZoom, setViewerZoom] = useState(1);
  const previewStageRef = useRef<HTMLDivElement | null>(null);

  const sessionRef = useRef<PreviewSessionData | null>(null);
  const exitRevocationTokenRef = useRef<string | null>(null);
  const actionInFlightRef = useRef(false);
  const cleanupTimeoutRef = useRef<number | null>(null);

  const viewerUrl = useMemo(() => {
    if (!session || typeof window === "undefined") return "";
    return buildViewerIframeUrl(viewerOrigin, window.location.origin, session.documentUrl, viewerZoom);
  }, [session, viewerOrigin, viewerZoom]);

  useEffect(() => {
    const updateViewerZoom = () => {
      const stage = previewStageRef.current;
      if (!stage || stage.clientWidth === 0) return;
      const compact = window.matchMedia("(max-width: 520px)").matches;
      const frameHeight = compact
        ? Math.max(390, window.innerHeight * 0.68)
        : Math.max(540, Math.min(window.innerHeight, 960));
      const pageWidth = book.formatWidthMm * 96 / 25.4;
      const pageHeight = book.formatHeightMm * 96 / 25.4;
      const availableWidth = stage.clientWidth - 2;
      const availableHeight = frameHeight - 60;
      const zoom = Math.min(1, availableWidth / pageWidth, availableHeight / pageHeight);
      const safeZoom = Math.floor(zoom * 1000) / 1000;
      setViewerZoom((current) => Math.abs(current - safeZoom) < 0.005 ? current : safeZoom);
    };
    const stage = previewStageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(updateViewerZoom);
    observer.observe(stage);
    window.addEventListener("resize", updateViewerZoom);
    updateViewerZoom();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateViewerZoom);
    };
  }, [book.formatHeightMm, book.formatWidthMm, lifecycle]);

  useEffect(() => {
    if (cleanupTimeoutRef.current !== null) {
      window.clearTimeout(cleanupTimeoutRef.current);
      cleanupTimeoutRef.current = null;
    }

    const revokeOnExit = (token: string) => {
      if (exitRevocationTokenRef.current === token) return;
      exitRevocationTokenRef.current = token;
      void fetch(`/api/previews/${token}`, { method: "DELETE", keepalive: true })
        .then((response) => {
          if (response.status !== 204 && response.status !== 404) {
            console.warn(`A sessão será removida pelo TTL do servidor se a revogação ao sair falhar (HTTP ${response.status}).`);
          }
        })
        .catch(() => {
          console.warn("A sessão será removida pelo TTL do servidor se a revogação ao sair falhar.");
        });
    };
    const onPageHide = () => {
      const activeSession = sessionRef.current;
      if (!activeSession) return;
      sessionRef.current = null;
      revokeOnExit(activeSession.token);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || sessionRef.current) return;
      setSession(null);
      setLifecycle("expired");
      setViewerState("idle");
      setRemainingLabel("Expirada");
      setSessionError("A sessão foi encerrada ao sair desta página. Abra uma nova sessão para continuar.");
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      const token = sessionRef.current?.token;
      if (token) cleanupTimeoutRef.current = window.setTimeout(() => revokeOnExit(token), 0);
    };
  }, []);

  useEffect(() => {
    if (lifecycle !== "active" || !session) return;
    let active = true;
    const expireLocally = () => {
      setRemainingLabel("Verificando validade no servidor…");
      void fetchPreviewWithTimeout(session.documentUrl, { cache: "no-store" }, SESSION_ACTION_TIMEOUT_MS)
        .then(async (response) => {
          await response.body?.cancel();
          if (!active) return;
          if (response.status === 404) {
            sessionRef.current = null;
            setSession(null);
            setLifecycle("expired");
            setViewerState("idle");
            setSessionError("A sessão expirou no servidor. Abra uma nova prévia para continuar.");
            return;
          }
          if (!response.ok) throw new Error("Não foi possível confirmar a validade da sessão.");
          setRemainingLabel("Prazo estimado atingido");
          setActionNotice("O servidor ainda considera a sessão válida. Renove-a para estender o prazo.");
        })
        .catch((error: unknown) => {
          if (!active) return;
          setRemainingLabel("Validade não confirmada");
          setSessionError(
            error instanceof PreviewRequestTimeoutError
              ? "A confirmação da sessão demorou demais. O servidor continua sendo a autoridade sobre sua validade."
              : "Não foi possível confirmar a validade da sessão. Tente renovar para consultar o servidor.",
          );
        });
    };
    const updateCountdown = () => {
      const status = formatRemainingTime(session.expiresAtMs, Date.now());
      if (status.expired) {
        expireLocally();
        return true;
      }
      setRemainingLabel(status.label);
      return false;
    };
    if (updateCountdown()) return () => { active = false; };
    const timer = window.setInterval(() => {
      if (updateCountdown()) window.clearInterval(timer);
    }, 1_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [lifecycle, session]);

  useEffect(() => {
    if (lifecycle !== "active" || viewerState !== "loading") return;
    const timer = window.setTimeout(() => {
      setViewerState("error");
      setViewerError("O Viewer demorou demais para carregar. Verifique o serviço local ou tente novamente.");
    }, VIEWER_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [lifecycle, session, viewerState, viewerReload]);

  async function openPreview() {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setLifecycle("creating");
    setSession(null);
    sessionRef.current = null;
    setViewerState("idle");
    setViewerError("");
    setSessionError("");
    setActionNotice("");
    setRemainingLabel("");
    try {
      const viewerResponse = await fetchPreviewWithTimeout(
        `${viewerOrigin}/`,
        { method: "HEAD", mode: "cors", cache: "no-store" },
        VIEWER_CHECK_TIMEOUT_MS,
      );
      if (!viewerResponse.ok) {
        setLifecycle("error");
        setViewerState("error");
        setSessionError("O Vivliostyle Viewer está indisponível. Verifique o serviço local e tente novamente.");
        return;
      }

      const { response, payload } = await fetchPreviewWithTimeout(
        `/api/books/${book.id}/previews`,
        { method: "POST" },
        SESSION_CREATE_TIMEOUT_MS,
        async (response) => ({
          response,
          payload: await response.json() as Partial<PreviewCreatedResponse> & { error?: string; requestId?: string },
        }),
      );
      if (!response.ok) {
        setLifecycle("error");
        setSessionError(formatPreviewCreationError(response.status, payload.error, payload.requestId));
        return;
      }
      const nextSession = toPreviewSessionData(payload as PreviewCreatedResponse);
      if (!nextSession) {
        setLifecycle("error");
        setSessionError("A resposta da sessão de prévia é inválida.");
        return;
      }
      sessionRef.current = nextSession;
      exitRevocationTokenRef.current = null;
      setSession(nextSession);
      setRemainingLabel(formatRemainingTime(nextSession.expiresAtMs, Date.now()).label);
      setLifecycle("active");
      setViewerState("loading");
    } catch (error: unknown) {
      setLifecycle("error");
      setViewerState("error");
      setSessionError(
        error instanceof PreviewRequestTimeoutError
          ? "A requisição demorou demais. Nenhuma sessão foi confirmada; aguarde antes de tentar novamente."
          : "Não foi possível conectar ao Viewer ou ao servidor de prévia.",
      );
    } finally {
      actionInFlightRef.current = false;
    }
  }

  async function renewSession() {
    if (!session || lifecycle !== "active" || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setRenewing(true);
    setSessionError("");
    setActionNotice("");
    try {
      const { response, payload } = await fetchPreviewWithTimeout(
        `/api/previews/${session.token}/renew`,
        { method: "POST" },
        SESSION_ACTION_TIMEOUT_MS,
        async (response) => ({
          response,
          payload: await response.json() as Partial<PreviewRenewedResponse> & { error?: string },
        }),
      );
      if (!response.ok) {
        const mapped = formatPreviewSessionError(response.status, payload.error);
        if (mapped.expiredOrMissing) {
          sessionRef.current = null;
          setSession(null);
          setLifecycle("expired");
          setViewerState("idle");
          setRemainingLabel("Expirada");
        }
        setSessionError(mapped.message);
        return;
      }
      const renewedSession = toPreviewSessionData(payload as PreviewRenewedResponse);
      if (!renewedSession) {
        setSessionError("A resposta de renovação da sessão é inválida.");
        return;
      }
      sessionRef.current = renewedSession;
      exitRevocationTokenRef.current = null;
      setSession(renewedSession);
      setRemainingLabel(formatRemainingTime(renewedSession.expiresAtMs, Date.now()).label);
      setViewerState("loading");
      setViewerError("");
      setViewerReload((value) => value + 1);
      setActionNotice("Sessão renovada com novo token.");
    } catch (error: unknown) {
      setSessionError(
        error instanceof PreviewRequestTimeoutError
          ? "A renovação demorou demais; verifique a sessão no servidor antes de tentar novamente."
          : "Não foi possível conectar ao servidor para renovar a sessão.",
      );
    } finally {
      setRenewing(false);
      actionInFlightRef.current = false;
    }
  }

  async function revokeSession() {
    if (!session || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setRevoking(true);
    setSessionError("");
    setActionNotice("");
    try {
      const response = await fetchPreviewWithTimeout(
        `/api/previews/${session.token}`,
        { method: "DELETE" },
        SESSION_ACTION_TIMEOUT_MS,
      );
      if (response.status === 204 || response.status === 404) {
        sessionRef.current = null;
        exitRevocationTokenRef.current = session.token;
        setSession(null);
        setLifecycle("revoked");
        setViewerState("idle");
        setViewerError("");
        setRemainingLabel("");
        setActionNotice(
          response.status === 204
            ? "Sessão de prévia encerrada e revogada."
            : "Sessão encerrada; ela já havia expirado ou sido revogada no servidor.",
        );
        return;
      }
      setSessionError("Não foi possível encerrar a sessão de prévia. Tente novamente.");
    } catch (error: unknown) {
      setSessionError(
        error instanceof PreviewRequestTimeoutError
          ? "O encerramento demorou demais; a sessão continuará limitada pelo TTL do servidor."
          : "Não foi possível conectar ao servidor para encerrar a sessão.",
      );
    } finally {
      setRevoking(false);
      actionInFlightRef.current = false;
    }
  }

  return <section className="preview-workspace" data-testid="preview-workspace" aria-labelledby="preview-workspace-title">
    <div className="preview-toolbar" role="toolbar" aria-label="Controles da sessão de prévia">
      <div className="preview-summary">
        <p className="eyebrow">PRÉVIA PAGINADA</p>
        <h2 id="preview-workspace-title">{book.title}</h2>
        <p className="muted">
          {book.author} · {book.templateName} · {book.formatLabel} · {book.sectionCount} {book.sectionCount === 1 ? "seção salva" : "seções salvas"}
        </p>
      </div>

      <div className="preview-actions">
        {lifecycle !== "active" ? (
          <button
            type="button"
            className="primary-button preview-action-button"
            data-testid="preview-open"
            disabled={lifecycle === "creating"}
            onClick={() => void openPreview()}
          >
            {lifecycle === "creating" ? "Preparando prévia…" : lifecycle === "expired" ? "Abrir nova prévia" : "Abrir prévia"}
          </button>
        ) : (
          <div className="preview-session-controls">
            <span className="preview-timer" data-testid="preview-timer" aria-live="polite">
              Prazo estimado: {remainingLabel}
            </span>
            <button
              type="button"
              className="secondary-button"
              data-testid="preview-renew"
              disabled={renewing || revoking}
              onClick={() => void renewSession()}
            >
              {renewing ? "Renovando…" : "Renovar sessão"}
            </button>
            <button
              type="button"
              className="secondary-button preview-revoke-button"
              data-testid="preview-revoke"
              disabled={renewing || revoking}
              onClick={() => void revokeSession()}
            >
              {revoking ? "Encerrando…" : "Encerrar sessão"}
            </button>
          </div>
        )}
      </div>
    </div>

    <p className="preview-banner preview-banner-notice" role="note" data-testid="preview-saved-content-note">
      A prévia usa apenas o conteúdo e o design salvos no livro. Alterações não salvas não são enviadas automaticamente.
    </p>

    {actionNotice && (
      <p className="preview-banner preview-banner-notice" role="status" data-testid={lifecycle === "revoked" ? "preview-revoked" : "preview-notice"}>
        {actionNotice}
      </p>
    )}

    {lifecycle === "creating" && (
      <div className="preview-state-panel" role="status" data-testid="preview-loading">
        <h3>Preparando sessão de prévia…</h3>
        <p className="muted">Conferindo o Viewer e montando o pacote editorial com o conteúdo e o design salvos.</p>
      </div>
    )}

    {lifecycle === "expired" && (
      <div className="preview-state-panel preview-state-alert" role="alert" data-testid="preview-expired">
        <h3>Sessão expirada</h3>
        <p>{sessionError || "A sessão de prévia expirou. Abra uma nova sessão para continuar."}</p>
      </div>
    )}

    {lifecycle === "error" && sessionError && (
      <div className="preview-banner preview-banner-error" role="alert" data-testid={viewerState === "error" ? "preview-viewer-unavailable" : "preview-error"}>
        {sessionError}
      </div>
    )}

    {lifecycle === "active" && sessionError && (
      <div className="preview-banner preview-banner-error" role="alert" data-testid="preview-error">
        {sessionError}
      </div>
    )}

    {lifecycle === "idle" && (
      <div className="preview-state-panel" data-testid="preview-idle">
        <h3>Prévia fiel de publicação</h3>
        <p className="muted">A prévia usa a revisão persistida do manuscrito e do design em uma sessão temporária.</p>
      </div>
    )}

    {lifecycle === "revoked" && (
      <div className="preview-state-panel" data-testid="preview-closed-state">
        <h3>Sessão encerrada</h3>
        <p className="muted">Os arquivos temporários e o token desta prévia foram revogados no servidor.</p>
      </div>
    )}

    {lifecycle === "active" && session && viewerUrl && (
      <div className="preview-stage" ref={previewStageRef}>
        <p className="preview-viewer-guidance" role="note" data-testid="preview-viewer-guidance">
          Navegue pelas páginas com os controles nativos do Viewer. O estado de carregamento e as mensagens internas do documento são responsabilidade dele.
        </p>
        {viewerState === "loading" && (
          <div className="preview-viewer-overlay" role="status" data-testid="preview-viewer-loading">
            Abrindo o Vivliostyle Viewer…
          </div>
        )}
        {viewerState === "error" && (
          <div className="preview-banner preview-banner-error" role="alert" data-testid="preview-viewer-unavailable">
            <p>{viewerError || "Falha ao carregar o Vivliostyle Viewer."}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setViewerError("");
                setViewerState("loading");
                setViewerReload((value) => value + 1);
              }}
            >
              Tentar carregar novamente
            </button>
          </div>
        )}
        <iframe
          key={`${session.token}-${viewerReload}`}
          src={viewerUrl}
          title={`Prévia paginada de ${book.title}`}
          className="preview-viewer-frame"
          data-testid="preview-iframe"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
          referrerPolicy="no-referrer"
          hidden={viewerState === "error"}
          onLoad={() => setViewerState("loaded")}
          onError={() => {
            setViewerState("error");
            setViewerError("Falha ao carregar o Vivliostyle Viewer. Verifique o serviço local.");
          }}
        />
      </div>
    )}
  </section>;
}
