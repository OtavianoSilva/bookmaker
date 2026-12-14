"use client";

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useId, useLayoutEffect, useRef, useState } from "react";

export function FootnoteView({ node }: ReactNodeViewProps) {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const markerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const marker = markerRef.current;
    const content = contentRef.current;
    if (!marker || !content) return;

    const position = () => {
      const markerRect = marker.getBoundingClientRect();
      const contentRect = content.getBoundingClientRect();
      const markerLeft = markerRect.left;
      const contentWidth = contentRect.width;
      const left = Math.max(16, Math.min(markerLeft, window.innerWidth - contentWidth - 16));
      content.style.left = `${left - markerLeft}px`;
      if (markerRect.bottom + contentRect.height + 16 > window.innerHeight && markerRect.top > contentRect.height + 16) {
        content.style.top = `${-contentRect.height - 6}px`;
      } else {
        content.style.top = "";
      }
    };

    position();
    const scrollContainer = marker.closest<HTMLElement>('[data-testid="document-scroll-column"]');
    scrollContainer?.addEventListener("scroll", position, { passive: true });
    window.addEventListener("resize", position);
    return () => {
      scrollContainer?.removeEventListener("scroll", position);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  const text = typeof node.attrs.text === "string" ? node.attrs.text : "";

  return (
    <NodeViewWrapper as="span" className={`footnote-node ${open ? "footnote-open" : ""}`} contentEditable={false} data-testid="footnote-node">
      <button
        ref={markerRef}
        type="button"
        className="footnote-marker"
        aria-label={open ? "Fechar nota de rodapé" : "Consultar nota de rodapé"}
        aria-expanded={open}
        aria-controls={contentId}
        data-testid="footnote-marker"
        onMouseDown={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        onClick={() => setOpen((current) => !current)}
      >
        [nota]
      </button>
      <span ref={contentRef} id={contentId} className="footnote-content" role="note" aria-live="polite" hidden={!open} data-testid="footnote-content">
        {text || "Nota sem conteúdo."}
      </span>
    </NodeViewWrapper>
  );
}
