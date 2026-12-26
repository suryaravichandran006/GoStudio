"use client";

import React, { useEffect, useRef, useState } from "react";
import { Columns2, Layers, X } from "lucide-react";
import type { ArtifactDTO } from "@/lib/shared/contracts";

interface CompareModalProps {
  left: ArtifactDTO | null;
  right: ArtifactDTO | null;
  onClose: () => void;
}

export function CompareModal({ left, right, onClose }: CompareModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<"side" | "split">("side");
  const [splitPct, setSplitPct] = useState(50);

  const canSplit = Boolean(
    left?.kind === "image" &&
      right?.kind === "image" &&
      left.primaryFile?.url &&
      right.primaryFile?.url,
  );

  useEffect(() => {
    if (!left || !right) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      restoreRef.current?.focus();
    };
  }, [left, right, onClose]);

  if (!left || !right) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compare generated plates"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#11100e]/92 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[94dvh] w-full max-w-6xl flex-col overflow-hidden border border-[#3a3630] bg-[#161513] text-[var(--text-on-dark)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2c2924] px-4 py-3 sm:px-5">
          <div>
            <p className="font-mono-meta text-[10px] uppercase tracking-[0.12em] text-[#a9a296]">
              Batch comparison
            </p>
            <h2 className="font-display text-2xl leading-tight">Compare plates</h2>
          </div>

          <div className="flex items-center gap-2">
            {canSplit && (
              <div role="group" aria-label="Comparison view mode" className="flex border border-[#3d3933]">
                <button
                  type="button"
                  aria-pressed={mode === "side"}
                  onClick={() => setMode("side")}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 px-3 text-xs ${
                    mode === "side" ? "bg-[#f6f3ec] font-medium text-[#161513]" : "text-[#d7d1c7]"
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Side by side
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "split"}
                  onClick={() => setMode("split")}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 px-3 text-xs ${
                    mode === "split" ? "bg-[#f6f3ec] font-medium text-[#161513]" : "text-[#d7d1c7]"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Slider
                </button>
              </div>
            )}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close comparison"
              className="inline-flex h-10 w-10 items-center justify-center border border-[#35312b] text-[#d7d1c7] hover:border-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#0c0b0a] p-4 sm:p-6">
          {mode === "split" && canSplit ? (
            <div className="mx-auto max-w-3xl space-y-3">
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={right.primaryFile!.url}
                  alt={right.title || "Plate B"}
                  className="absolute inset-0 h-full w-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={left.primaryFile!.url}
                    alt={left.title || "Plate A"}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 top-0 w-[2px] bg-[var(--accent)]"
                  style={{ left: `${splitPct}%` }}
                />
              </div>
              <div className="flex items-center gap-3 text-xs text-[#d7d1c7]">
                <span className="truncate">{left.title || "Plate A"}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  aria-label="Comparison split position"
                  className="flex-1 accent-[var(--accent)]"
                />
                <span className="truncate">{right.title || "Plate B"}</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[
                { label: "A", art: left },
                { label: "B", art: right },
              ].map(({ label, art }) => (
                <figure key={art.localId} className="flex flex-col border border-[#2c2924] bg-[#161513]">
                  <div className="flex min-h-[260px] flex-1 items-center justify-center bg-[#0c0b0a] p-2">
                    {art.kind === "video" && art.primaryFile?.url ? (
                      <video src={art.primaryFile.url} controls playsInline className="max-h-[60dvh] w-full object-contain" />
                    ) : art.kind === "audio" && art.primaryFile?.url ? (
                      <audio src={art.primaryFile.url} controls className="w-full px-4" />
                    ) : art.primaryFile?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={art.primaryFile.url}
                        alt={art.title || `Plate ${label}`}
                        className="max-h-[60dvh] w-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-[#a9a296]">Preview unavailable</span>
                    )}
                  </div>
                  <figcaption className="flex items-center justify-between border-t border-[#2c2924] px-3 py-2 text-xs">
                    <span className="truncate">
                      <span className="font-mono-meta mr-2 text-[var(--accent)]">{label}</span>
                      {art.title || art.kind}
                    </span>
                    {art.isFinal && (
                      <span className="font-mono-meta text-[10px] uppercase tracking-[0.08em] text-[var(--accent)]">
                        Final
                      </span>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
