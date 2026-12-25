"use client";

import React, { useEffect, useRef } from "react";
import { Download, ExternalLink, Sparkles, X } from "lucide-react";
import type { ArtifactDTO } from "@/lib/shared/contracts";
import { extensionForMime, sanitizeDisplayFilename } from "@/lib/shared/validation";

interface ArtifactModalProps {
  artifact: ArtifactDTO | null;
  onClose: () => void;
  onRefine: (artifact: ArtifactDTO) => void;
  disableRefine?: boolean;
}

export function ArtifactModal({ artifact, onClose, onRefine, disableRefine = false }: ArtifactModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!artifact) return;
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    document.body.style.overflow = "hidden";

    const videoEl = videoRef.current;
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = "";
      if (videoEl) {
        try {
          videoEl.pause();
        } catch {
          // ignore
        }
      }
      restoreFocusRef.current?.focus();
    };
  }, [artifact, onClose]);

  if (!artifact || !artifact.primaryFile) return null;
  const primary = artifact.primaryFile;
  const filename = sanitizeDisplayFilename(
    `${artifact.title || "frame-output"}.${extensionForMime(primary.mimeType)}`,
    `frame-output.${extensionForMime(primary.mimeType)}`,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={artifact.title || "Media preview"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[var(--text-primary)]">
              {artifact.title || (artifact.kind === "video" ? "Generated video" : "Generated image")}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {primary.mimeType}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#0b0c0a] p-3 sm:p-6">
          {artifact.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={primary.url}
              alt={artifact.title || "Generated image preview"}
              className="max-h-[72dvh] max-w-full object-contain"
            />
          ) : artifact.kind === "video" ? (
            <video
              ref={videoRef}
              aria-label={artifact.title || "Generated video preview"}
              src={primary.url}
              controls
              playsInline
              className="max-h-[72dvh] max-w-full bg-black object-contain"
            />
          ) : (
            <a
              href={primary.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md border border-[var(--border-subtle)] px-4 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Open file
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-4 py-3">
          <a
            href={primary.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3.5 text-sm text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Open original
          </a>
          <a
            href={primary.url}
            download={filename}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3.5 text-sm text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download
          </a>
          <button
            type="button"
            disabled={disableRefine}
            onClick={() => {
              onRefine(artifact);
              onClose();
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Refine in chat
          </button>
        </div>
      </div>
    </div>
  );
}
