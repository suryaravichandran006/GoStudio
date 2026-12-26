"use client";

import React, { useState } from "react";
import { Download, ExternalLink, Maximize2, RefreshCw, AlertCircle, Film, Image as ImageIcon, CornerDownRight, Volume2, Box, Check } from "lucide-react";
import type { ArtifactDTO } from "@/lib/shared/contracts";
import { extensionForMime, sanitizeDisplayFilename } from "@/lib/shared/validation";

interface ArtifactCardProps {
  artifact: ArtifactDTO;
  promptHint?: string;
  frameIndex?: string;
  isRefined?: boolean;
  onOpen: (artifact: ArtifactDTO) => void;
  onRefine: (artifact: ArtifactDTO) => void;
  onRefresh: (artifactId: string) => Promise<void>;
  onSelectFinal?: (artifact: ArtifactDTO) => void;
  disableRefine?: boolean;
}

export function ArtifactCard({
  artifact,
  promptHint,
  frameIndex,
  isRefined = false,
  onOpen,
  onRefine,
  onRefresh,
  onSelectFinal,
  disableRefine = false,
}: ArtifactCardProps) {
  const [ratio, setRatio] = useState<number>();
  const [mediaFailed, setMediaFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const primary = artifact.primaryFile;
  const altText = artifact.title || (promptHint ? `Generated media for: ${promptHint.slice(0, 140)}` : "Generated media");
  const downloadFilename = primary
    ? sanitizeDisplayFilename(
        `${artifact.title || "frame-output"}.${extensionForMime(primary.mimeType)}`,
        `frame-output.${extensionForMime(primary.mimeType)}`,
      )
    : "frame-output";

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh(artifact.localId);
      setMediaFailed(false);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <figure style={ratio && !mediaFailed ? { width: `min(${58 * ratio}dvh, ${660 * ratio}px)` } : undefined}
      className="plate-reveal w-fit max-w-full min-w-[min(100%,20rem)] self-start flex flex-col overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
      <div className={`relative flex items-center justify-center ${primary && !mediaFailed && artifact.kind !== "other" ? "bg-[var(--bg-workspace)]" : "bg-[var(--bg-media-mat)]"}`}>
        {!primary || mediaFailed ? (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <AlertCircle className="h-5 w-5 text-[#f0b45a]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--text-on-dark)]">
                {mediaFailed ? "Preview unavailable" : "File no longer attached"}
              </p>
              <p className="max-w-xs text-xs leading-relaxed text-[#bdb7ac]">
                The media link may have expired. Refresh to check for an updated link.
              </p>
            </div>
            {artifact.error && <details className="text-xs text-[var(--text-on-dark)]"><summary>File details</summary>{artifact.error}</details>}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#45413b] px-3.5 py-1.5 text-xs font-medium text-[var(--text-on-dark)] transition-colors hover:border-[var(--text-on-dark)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              {refreshing ? "Refreshing…" : "Refresh link"}
            </button>
          </div>
        ) : artifact.kind === "image" ? (
          <button
            type="button"
            onClick={() => onOpen(artifact)}
            className="block w-full cursor-zoom-in focus-visible:outline-offset-[-3px]"
            aria-label={`Open full preview of ${altText}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={primary.url}
              alt={altText}
              loading="lazy"
              onLoad={({currentTarget: img}) => setRatio(img.naturalWidth / img.naturalHeight)}
              onError={() => setMediaFailed(true)}
              className="mx-auto max-h-[min(58dvh,660px)] w-full max-w-full object-contain"
            />
          </button>
        ) : artifact.kind === "video" ? (
          <video
            src={primary.url}
            aria-label={altText}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={({currentTarget: video}) => {
              if (video.videoHeight) setRatio(video.videoWidth / video.videoHeight);
            }}
            onError={() => setMediaFailed(true)}
            className="max-h-[min(58dvh,660px)] w-auto max-w-full object-contain"
          >
            Your browser cannot play this video inline.
          </video>
        ) : artifact.kind === "audio" ? (
          <div className="flex w-full flex-col items-center gap-4 px-6 py-10">
            <Volume2 className="h-7 w-7 text-[var(--accent)]" aria-hidden="true" />
            <audio
              src={primary.url}
              controls
              preload="metadata"
              aria-label={altText}
              onError={() => setMediaFailed(true)}
              className="w-full max-w-md"
            />
          </div>
        ) : artifact.kind === "3d" ? (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <Box className="h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--text-on-dark)]">3D Asset Ready</p>
            <p className="font-mono-meta text-xs text-[#bdb7ac]">{primary.mimeType}</p>
            <a
              href={primary.url}
              target="_blank"
              rel="noopener noreferrer"
              download={downloadFilename}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#45413b] px-3.5 py-1.5 text-xs font-medium text-[var(--text-on-dark)] transition-colors hover:border-[var(--text-on-dark)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open / download model
            </a>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <p className="text-sm font-medium text-[var(--text-on-dark)]">Unsupported preview format</p>
            <p className="font-mono-meta text-xs text-[#bdb7ac]">{primary.mimeType}</p>
            <a
              href={primary.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#45413b] px-3.5 py-1.5 text-xs font-medium text-[var(--text-on-dark)] transition-colors hover:border-[var(--text-on-dark)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open original
            </a>
          </div>
        )}
      </div>

      {artifact.error && primary && !mediaFailed && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--warning-bg)] px-3.5 py-2 text-xs text-[var(--warning)]">
          <details><summary>Some changes may be missing · Details</summary>{artifact.error}</details>
        </div>
      )}

      {/* Crisp archival contact-sheet caption bar */}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5 text-xs text-[var(--text-secondary)]">
          {frameIndex && (
            <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">{frameIndex}</span>
          )}
          <span className="inline-flex items-center gap-1.5 truncate">
            {artifact.kind === "video" ? (
              <Film className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            ) : artifact.kind === "audio" ? (
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            ) : artifact.kind === "3d" ? (
              <Box className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            ) : (
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            )}
            <span className="truncate font-medium text-[var(--text-primary)]">
              {artifact.title || (artifact.kind === "video" ? "Video plate" : artifact.kind === "audio" ? "Audio track" : artifact.kind === "3d" ? "3D asset" : artifact.kind === "image" ? "Image plate" : "File")}
            </span>
            {primary?.mimeType && (
              <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">
                {primary.mimeType.split("/")[1]?.toUpperCase() ?? primary.mimeType}
              </span>
            )}
            {artifact.isFinal && (
              <span className="font-mono-meta bg-[var(--accent)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.06em] text-[var(--accent-fg)]">
                Final
              </span>
            )}
            {isRefined && (
              <span className="font-mono-meta text-[10px] uppercase tracking-[0.06em] text-[var(--accent)]">
                Refined
              </span>
            )}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-1">
          {primary && !mediaFailed && artifact.kind !== "other" && (
            <>
              <button
                type="button"
                onClick={() => onOpen(artifact)}
                aria-label="Expand media"
                title="Expand"
                className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <a
                href={primary.url}
                download={downloadFilename}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open or download original media"
                title="Open original / download"
                className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </>
          )}
          {onSelectFinal && (
            <button
              type="button"
              onClick={() => onSelectFinal(artifact)}
              aria-pressed={Boolean(artifact.isFinal)}
              title={artifact.isFinal ? "Marked as final deliverable" : "Select as final deliverable"}
              className={`inline-flex h-9 items-center gap-1 border px-2.5 text-xs font-medium transition-colors ${
                artifact.isFinal
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {artifact.isFinal ? "Final" : "Select"}
            </button>
          )}
          <button
            type="button"
            onClick={() => onRefine(artifact)}
            disabled={disableRefine}
            className="ml-1 inline-flex h-9 items-center gap-1.5 border border-[var(--text-primary)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:text-[var(--text-muted)] disabled:hover:bg-[var(--bg-surface)]"
          >
            <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            Refine
          </button>
        </div>
      </figcaption>
    </figure>
  );
}
