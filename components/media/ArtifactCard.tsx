"use client";

import React, { useState } from "react";
import { Download, ExternalLink, Maximize2, RefreshCw, Sparkles, AlertCircle, Film, Image as ImageIcon } from "lucide-react";
import type { ArtifactDTO } from "@/lib/shared/contracts";
import { extensionForMime, sanitizeDisplayFilename } from "@/lib/shared/validation";

interface ArtifactCardProps {
  artifact: ArtifactDTO;
  promptHint?: string;
  onOpen: (artifact: ArtifactDTO) => void;
  onRefine: (artifact: ArtifactDTO) => void;
  onRefresh: (artifactId: string) => Promise<void>;
  disableRefine?: boolean;
}

export function ArtifactCard({
  artifact,
  promptHint,
  onOpen,
  onRefine,
  onRefresh,
  disableRefine = false,
}: ArtifactCardProps) {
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
    <figure className="group flex flex-col overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="relative flex min-h-[200px] items-center justify-center bg-[#0c0d0b]">
        {!primary || mediaFailed ? (
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <AlertCircle className="h-5 w-5 text-[var(--warning)]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {mediaFailed ? "Preview unavailable" : "File no longer attached"}
              </p>
              <p className="max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
                {artifact.error || "The media link may have expired. Refresh to check for an updated link."}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              {refreshing ? "Refreshing…" : "Refresh link"}
            </button>
          </div>
        ) : artifact.kind === "image" ? (
          <button
            type="button"
            onClick={() => onOpen(artifact)}
            className="block w-full cursor-zoom-in focus-visible:outline-offset-[-2px]"
            aria-label={`Open full preview of ${altText}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={primary.url}
              alt={altText}
              loading="lazy"
              onError={() => setMediaFailed(true)}
              className="mx-auto max-h-[520px] w-full object-contain"
            />
          </button>
        ) : artifact.kind === "video" ? (
          <video
            src={primary.url}
            aria-label={altText}
            controls
            playsInline
            preload="metadata"
            onError={() => setMediaFailed(true)}
            className="max-h-[520px] w-full bg-black object-contain"
          >
            Your browser cannot play this video inline.
          </video>
        ) : (
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">Unsupported preview format</p>
            <p className="text-xs text-[var(--text-secondary)]">{primary.mimeType}</p>
            <a
              href={primary.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open original
            </a>
          </div>
        )}
      </div>

      {artifact.error && primary && !mediaFailed && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning)]">
          {artifact.error}
        </div>
      )}

      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--text-secondary)]">
          {artifact.kind === "video" ? (
            <Film className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          ) : (
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          )}
          <span className="truncate">
            {artifact.kind === "video" ? "Video" : artifact.kind === "image" ? "Image" : "File"}
            {primary?.mimeType ? ` · ${primary.mimeType.split("/")[1]?.toUpperCase() ?? primary.mimeType}` : ""}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {primary && !mediaFailed && artifact.kind !== "other" && (
            <>
              <button
                type="button"
                onClick={() => onOpen(artifact)}
                aria-label="Expand media"
                title="Expand"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </>
          )}
          <button
            type="button"
            onClick={() => onRefine(artifact)}
            disabled={disableRefine}
            className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Refine
          </button>
        </div>
      </figcaption>
    </figure>
  );
}
