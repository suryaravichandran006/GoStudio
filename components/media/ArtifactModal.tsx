"use client";

import React, { useEffect, useRef } from "react";
import { CornerDownRight, Download, ExternalLink, X } from "lucide-react";
import type { ArtifactDTO } from "@/lib/shared/contracts";
import { extensionForMime, sanitizeDisplayFilename } from "@/lib/shared/validation";

interface ArtifactModalProps {
  artifact: ArtifactDTO | null;
  onClose: () => void;
  onRefine: (artifact: ArtifactDTO) => void;
  disableRefine?: boolean;
  openSource?: () => void;
}

export function ArtifactModal({ artifact, onClose, onRefine, openSource, disableRefine = false }: ArtifactModalProps) {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#11100e]/92 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[94dvh] w-fit min-w-[min(100%,20rem)] max-w-full flex-col overflow-auto border border-[#3a3630] bg-[#161513] text-[var(--text-on-dark)]">
        <div className="flex items-center justify-between gap-3 border-b border-[#2c2924] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="font-display truncate text-xl leading-tight">
              {artifact.title || (artifact.kind === "video" ? "Generated video" : "Generated image")}
            </p>
            <p className="font-mono-meta text-[11px] uppercase tracking-[0.06em] text-[#a9a296]">
              {primary.mimeType.split("/").pop()}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="inline-flex h-10 w-10 items-center justify-center border border-[#35312b] text-[#d7d1c7] transition-colors hover:border-[var(--text-on-dark)] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 items-center justify-center">
          {artifact.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={primary.url}
              alt={artifact.title || "Generated image preview"}
              className="max-h-[min(72dvh,calc(94dvh-12rem))] max-w-full object-contain"
            />
          ) : artifact.kind === "video" ? (
            <video
              ref={videoRef}
              src={primary.url}
              controls
              playsInline
              className="max-h-[min(72dvh,calc(94dvh-12rem))] max-w-full bg-black object-contain"
            />
          ) : (
            <a
              href={primary.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border border-[#45413b] px-4 py-2 text-sm text-[var(--text-on-dark)] hover:border-white"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Open file
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#2c2924] px-4 py-3 sm:px-5">
          <a
            href={primary.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] items-center gap-1.5 border border-[#3d3933] px-3.5 text-sm text-[#e6e1d7] transition-colors hover:border-white"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Open original
          </a>
          <a
            href={primary.url}
            download={filename}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] items-center gap-1.5 border border-[#3d3933] px-3.5 text-sm text-[#e6e1d7] transition-colors hover:border-white"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download
          </a>
          <button
            type="button"
            disabled={!openSource && disableRefine}
            onClick={() => {
              if (openSource) openSource();
              else onRefine(artifact);
              onClose();
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CornerDownRight className="h-4 w-4" aria-hidden="true" />
            {openSource ? "Open conversation" : "Refine in studio"}
          </button>
        </div>
      </div>
    </div>
  );
}
