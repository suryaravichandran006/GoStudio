"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight, Box, Columns2, Film, Image as ImageIcon, Search, Volume2, X } from "lucide-react";
import type { ArtifactDTO, ArtifactKind, LibraryArtifactDTO } from "@/lib/shared/contracts";

interface LibraryViewProps {
  artifacts: LibraryArtifactDTO[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenArtifact: (artifact: ArtifactDTO) => void;
  onCompareArtifacts?: (left: ArtifactDTO, right: ArtifactDTO) => void;
  onOpenConversation: (conversationId: string) => void;
  onBackToStudio: () => void;
}

type LibraryFilter = "all" | ArtifactKind | "final";

const FILTERS: Array<{ id: LibraryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "image", label: "Images" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "3d", label: "3D" },
  { id: "final", label: "Final" },
];

export function LibraryView({
  artifacts,
  loading,
  error,
  onRetry,
  onOpenArtifact,
  onCompareArtifacts,
  onOpenConversation,
  onBackToStudio,
}: LibraryViewProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return artifacts.filter((art) => {
      if (filter === "final" && !art.isFinal) return false;
      if (filter !== "all" && filter !== "final" && art.kind !== filter) return false;
      if (!q) return true;
      return (
        (art.title ?? "").toLowerCase().includes(q) ||
        art.conversationTitle.toLowerCase().includes(q) ||
        (art.promptHint ?? "").toLowerCase().includes(q)
      );
    });
  }, [artifacts, filter, query]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 2) return [prev[1]!, id];
      return [...prev, id];
    });
  };

  const selectedArtifacts = useMemo(
    () => selectedIds.map((id) => artifacts.find((a) => a.localId === id)).filter((a): a is LibraryArtifactDTO => Boolean(a)),
    [artifacts, selectedIds],
  );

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
        <div className="flex items-center gap-3">
          {selectedArtifacts.length === 2 && onCompareArtifacts && (
            <button
              type="button"
              onClick={() => onCompareArtifacts(selectedArtifacts[0]!, selectedArtifacts[1]!)}
              className="inline-flex min-h-[38px] items-center gap-1.5 bg-[var(--accent)] px-3.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              Compare 2 plates
            </button>
          )}
          <span className="font-mono-meta text-xs text-[var(--text-muted)]">
            {filtered.length} {filtered.length === 1 ? "plate" : "plates"}
          </span>
        </div>
      </div>

      {artifacts.length > 0 && (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="Filter library by media type" className="flex flex-wrap items-center gap-1">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.id)}
                  className={`min-h-[34px] px-3 text-xs font-medium transition-colors ${
                    active
                      ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles or prompts…"
              aria-label="Search library"
              className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-8 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {error ? (
        <div role="alert" className="mt-8 border-l-2 border-[var(--danger)] bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger)]">
          <p>{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              Retry
            </button>
          )}
        </div>
      ) : loading ? (
        <p className="py-16 text-sm text-[var(--text-muted)]">Loading session library…</p>
      ) : artifacts.length === 0 ? (
        <div className="mt-10 border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-16 text-center">
          <p className="font-display text-2xl text-[var(--text-primary)]">No generated works yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
            Images, videos, audio, and 3D assets you create in this session will automatically appear here for filtering, comparison, and reopening. Example inspiration imagery is never placed in your library.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="mt-6 inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-5 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
          >
            Return to studio
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-8 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
          No generated works match your current filter or search.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((art, index) => {
            const isSelected = selectedIds.includes(art.localId);
            return (
              <figure
                key={art.localId}
                className={`group flex flex-col overflow-hidden border bg-[var(--bg-surface)] shadow-[var(--shadow-card)] ${
                  isSelected ? "border-[var(--accent)] ring-1 ring-[var(--accent)]" : "border-[var(--border-subtle)]"
                }`}
              >
                <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-[var(--bg-media-mat)]">
                  <button
                    type="button"
                    onClick={() => onOpenArtifact(art)}
                    className="flex h-full w-full items-center justify-center"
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
                      ) : art.kind === "audio" ? (
                        <Volume2 className="h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
                      ) : art.kind === "3d" ? (
                        <Box className="h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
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

                  {onCompareArtifacts && (
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleSelect(art.localId)}
                      className={`font-mono-meta absolute right-2 top-2 px-2 py-1 text-[10px] uppercase tracking-[0.06em] transition-colors ${
                        isSelected
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "bg-[#161513]/80 text-[#f6f3ec] hover:bg-[var(--accent)]"
                      }`}
                    >
                      {isSelected ? "Selected" : "Compare"}
                    </button>
                  )}

                  {art.isFinal && (
                    <span className="font-mono-meta absolute left-2 top-2 bg-[var(--accent)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.06em] text-[var(--accent-fg)]">
                      Final
                    </span>
                  )}
                </div>
                <figcaption className="flex items-start justify-between gap-2 border-t border-[var(--border-subtle)] p-3.5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span className="font-mono-meta text-[10px]">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {art.kind === "video" ? (
                        <Film className="h-3 w-3" aria-hidden="true" />
                      ) : art.kind === "audio" ? (
                        <Volume2 className="h-3 w-3" aria-hidden="true" />
                      ) : art.kind === "3d" ? (
                        <Box className="h-3 w-3" aria-hidden="true" />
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
            );
          })}
        </div>
      )}
    </section>
  );
}
