"use client";

import React, { useEffect, useState } from "react";
import { RotateCcw, SlidersHorizontal, X } from "lucide-react";
import type { AgentModelOptionDTO, GenerationSettingsDTO } from "@/lib/shared/contracts";
import { listAgentModels } from "@/lib/client/api";

interface StudioControlsPopoverProps {
  settings: GenerationSettingsDTO;
  onChange: (settings: GenerationSettingsDTO) => void;
  configured: boolean;
  onClose: () => void;
}

const ASPECT_RATIOS: Array<NonNullable<GenerationSettingsDTO["aspectRatio"]>> = [
  "1:1",
  "4:3",
  "3:4",
  "16:9",
  "9:16",
  "3:2",
  "2:3",
  "21:9",
];

const RESOLUTIONS: Array<NonNullable<GenerationSettingsDTO["resolution"]>> = [
  "720p",
  "1080p",
  "2K",
  "4K",
];

const DURATIONS = [4, 5, 8, 10];

export function countActiveSettings(settings: GenerationSettingsDTO): number {
  let count = 0;
  if (settings.model) count++;
  if (settings.aspectRatio) count++;
  if (settings.resolution) count++;
  if (typeof settings.duration === "number") count++;
  if (settings.generateAudio === true) count++;
  if (settings.reviewBeforeGenerating === true) count++;
  return count;
}

export function StudioControlsPopover({
  settings,
  onChange,
  configured,
  onClose,
}: StudioControlsPopoverProps) {
  const [models, setModels] = useState<AgentModelOptionDTO[]>([]);
  const [modelsState, setModelsState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");

  useEffect(() => {
    if (!configured) {
      setModelsState("unavailable");
      return;
    }
    let cancelled = false;
    setModelsState("loading");
    void listAgentModels()
      .then((res) => {
        if (cancelled) return;
        setModels(res.models);
        setModelsState(res.available ? "ready" : "unavailable");
      })
      .catch(() => {
        if (!cancelled) setModelsState("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [configured]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const activeCount = countActiveSettings(settings);

  return (
    <section
      aria-label="Studio generation settings"
      className="fade-in mb-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <h3 className="font-mono-meta text-[11px] uppercase tracking-[0.1em] text-[var(--text-primary)]">
            Studio Controls
          </h3>
          {activeCount > 0 && (
            <span className="font-mono-meta bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--accent)]">
              {activeCount} active
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio controls"
            className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3.5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="sc-model" className="block text-xs font-medium text-[var(--text-secondary)]">
            Agent model
          </label>
          <select
            id="sc-model"
            value={settings.model ?? ""}
            onChange={(e) => onChange({ ...settings, model: e.target.value || null })}
            className="mt-1.5 min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Auto (agent selects)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
                {m.tag ? ` (${m.tag})` : ""}
              </option>
            ))}
          </select>
          {modelsState === "unavailable" && (
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Live model list unavailable while engine is offline.
            </p>
          )}
          {modelsState === "loading" && (
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">Loading available models…</p>
          )}
        </div>

        <div>
          <label htmlFor="sc-aspect" className="block text-xs font-medium text-[var(--text-secondary)]">
            Aspect ratio
          </label>
          <select
            id="sc-aspect"
            value={settings.aspectRatio ?? ""}
            onChange={(e) =>
              onChange({
                ...settings,
                aspectRatio: (e.target.value || null) as GenerationSettingsDTO["aspectRatio"],
              })
            }
            className="mt-1.5 min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Auto</option>
            {ASPECT_RATIOS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sc-res" className="block text-xs font-medium text-[var(--text-secondary)]">
            Resolution
          </label>
          <select
            id="sc-res"
            value={settings.resolution ?? ""}
            onChange={(e) =>
              onChange({
                ...settings,
                resolution: (e.target.value || null) as GenerationSettingsDTO["resolution"],
              })
            }
            className="mt-1.5 min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Auto</option>
            {RESOLUTIONS.map((res) => (
              <option key={res} value={res}>
                {res}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sc-duration" className="block text-xs font-medium text-[var(--text-secondary)]">
            Video duration
          </label>
          <select
            id="sc-duration"
            value={settings.duration ?? ""}
            onChange={(e) =>
              onChange({
                ...settings,
                duration: e.target.value ? Number.parseInt(e.target.value, 10) : null,
              })
            }
            className="mt-1.5 min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-xs text-[var(--text-primary)]"
          >
            <option value="">Auto</option>
            {DURATIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec} seconds
              </option>
            ))}
          </select>
        </div>

        <label className="flex min-h-[38px] cursor-pointer items-center gap-2.5 self-end border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3 text-xs text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={Boolean(settings.generateAudio)}
            onChange={(e) =>
              onChange({ ...settings, generateAudio: e.target.checked ? true : null })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Generate audio (video)</span>
        </label>

        <label className="flex min-h-[38px] cursor-pointer items-center gap-2.5 self-end border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3 text-xs text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={Boolean(settings.reviewBeforeGenerating)}
            onChange={(e) =>
              onChange({ ...settings, reviewBeforeGenerating: e.target.checked ? true : null })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Review plan before generating</span>
        </label>
      </div>

      <p className="mt-3 text-[11px] text-[var(--text-muted)]">
        Sent directly as <code className="font-mono-meta">generation_settings_overrides</code> to the fal Agent SDK. Leave on Auto for default agent orchestration.
      </p>
    </section>
  );
}
