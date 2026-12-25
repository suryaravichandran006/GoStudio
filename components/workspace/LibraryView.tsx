"use client";

import React from "react";
import { ArrowUpRight, Film, Image as ImageIcon } from "lucide-react";
import type { ArtifactDTO, LibraryArtifactDTO } from "@/lib/shared/contracts";

interface LibraryViewProps {
  artifacts: LibraryArtifactDTO[];
  loading: boolean;
  onOpenArtifact: (artifact: ArtifactDTO) => void;
  onOpenConversation: (conversationId: string) => void;
  onBackToStudio: () => void;
}

export function LibraryView({
  artifacts,
  loading,
  onOpenArtifact,
  onOpenConversation,
  onBackToStudio,
}: LibraryViewProps) {
  return (
    <section aria-label="Creative library" className="mx-auto w-full max-w-[1040px] py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Session contact sheet
          </p>
          <h2 className="font-display mt-2 text-3xl leading-tight text-[var(--text-primary)] sm:text-4xl">
            Generated works
          </h2>
        </div>
        <span className="font-mono-meta text-xs text-[var(--text-muted)]">
          {artifacts.length} {artifacts.length === 1 ? "plate" : "plates"}
        </span>
      </div>

      {loading ? (
        <p className="py-16 text-sm text-[var(--text-muted)]">Loading session library…</p>
      ) : artifacts.length === 0 ? (
        <div className="mt-10 border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-16 text-center">
          <p className="font-display text-2xl text-[var(--text-primary)]">No generated works yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
            Images and videos you create in this session will automatically appear here for quick inspection and reopening. Example inspiration imagery is never placed in your library.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="mt-6 inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-5 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
          >
            Return to studio
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {artifacts.map((art, index) => (
            <figure
              key={art.localId}
              className="group flex flex-col overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]"
            >
              <button
                type="button"
                onClick={() => onOpenArtifact(art)}
                className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-[var(--bg-media-mat)]"
                aria-label={`Inspect ${art.title || art.conversationTitle}`}
              >
                {art.primaryFile?.url ? (
                  art.kind === "video" ? (
                    <video
                      src={art.primaryFile.url}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={art.primaryFile.url}
                      alt={art.title || art.promptHint || "Generated media"}
                      loading="lazy"
                      className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  )
                ) : (
                  <span className="text-xs text-[#bdb7ac]">Preview unavailable</span>
                )}
              </button>
              <figcaption className="flex items-start justify-between gap-2 border-t border-[var(--border-subtle)] p-3.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-mono-meta text-[10px]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {art.kind === "video" ? (
                      <Film className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span className="truncate">{art.title || art.kind}</span>
                  </div>
                  <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {art.conversationTitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenConversation(art.conversationId)}
                  aria-label={`Open conversation ${art.conversationTitle}`}
                  title="Open conversation"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}
