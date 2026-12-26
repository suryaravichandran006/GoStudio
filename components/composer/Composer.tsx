"use client";

import { Thumbnail } from "@/components/media/Thumbnail";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, BookmarkPlus, CornerDownRight, Link2, Loader2, Paperclip, SlidersHorizontal, X } from "lucide-react";
import type { CreativeIntent, GenerationSettingsDTO } from "@/lib/shared/contracts";
import { countActiveSettings, StudioControlsPopover } from "@/components/composer/StudioControlsPopover";
import { MAX_ATTACHMENTS, MAX_PROMPT_CHARS, validateReferenceUrl } from "@/lib/shared/validation";
import { formatBytes, formatPromptWithIntent } from "@/lib/shared/presentation";

export interface DraftAttachment {
  clientId: string;
  kind: "upload" | "url" | "artifact";
  name: string;
  status: "ready" | "uploading" | "error";
  uploadId?: string;
  artifactId?: string;
  url?: string;
  previewUrl?: string;
  fallbackUrl?: string;
  sizeBytes?: number;
  error?: string;
  isObjectUrl?: boolean;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  intent: CreativeIntent;
  onIntentChange: (intent: CreativeIntent) => void;
  attachments: DraftAttachment[];
  onAttachFile: (file: File) => void;
  onAttachUrl: (url: string) => void;
  onRemoveAttachment: (clientId: string) => void;
  onSaveRecipe?: () => void;
  onSubmit: () => void;
  settings?: GenerationSettingsDTO;
  onSettingsChange?: (settings: GenerationSettingsDTO) => void;
  configured?: boolean;
  disabled?: boolean;
  disabledReason?: string | null;
  submitting?: boolean;
  isWaitingForInput?: boolean;
  maxUploadBytes: number;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}

const INTENTS: Array<{ id: CreativeIntent; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "image", label: "Image" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "3d", label: "3D" },
];

export function Composer({
  value,
  onChange,
  intent,
  onIntentChange,
  attachments,
  onAttachFile,
  onAttachUrl,
  onRemoveAttachment,
  onSaveRecipe,
  onSubmit,
  settings = {},
  onSettingsChange,
  configured = false,
  disabled = false,
  disabledReason = null,
  submitting = false,
  isWaitingForInput = false,
  maxUploadBytes,
  textareaRef: externalRef,
}: ComposerProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef ?? internalRef;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const activeSettingsCount = countActiveSettings(settings);

  // Auto-grow textarea between 1 and ~6 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value, textareaRef]);

  const hasUploading = attachments.some((a) => a.status === "uploading");
  const hasUploadError = attachments.some((a) => a.status === "error");
  const hasRefinement = attachments.some((a) => a.kind === "artifact");
  const canAttachMore = !disabled && !submitting && attachments.length < MAX_ATTACHMENTS;
  const promptLength = Math.max(value.length, formatPromptWithIntent(value, intent).length);
  const canSend =
    !urlOpen &&
    !disabled &&
    !submitting &&
    !hasUploading &&
    !hasUploadError &&
    value.trim().length > 0 &&
    promptLength <= MAX_PROMPT_CHARS;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!window.matchMedia("(pointer: coarse)").matches && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  };

  const handleAddUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAttachMore) return;
    const res = validateReferenceUrl(urlInput);
    if (!res.ok) {
      setUrlError(res.reason);
      return;
    }
    onAttachUrl(res.url);
    setUrlInput("");
    setUrlError(null);
    setUrlOpen(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (!canAttachMore) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onAttachFile(file);
    }
  };

  return (
    <div
      className="brief-editor relative"
      onDragOver={(e) => {
        e.preventDefault();
        if (canAttachMore) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-[var(--accent)] bg-[var(--bg-surface)]/95 text-sm font-medium text-[var(--accent)]">
          Drop a PNG, JPEG, or WebP reference image
        </div>
      )}

      {controlsOpen && onSettingsChange && (
        <StudioControlsPopover
          settings={settings}
          onChange={onSettingsChange}
          configured={configured}
          onClose={() => setControlsOpen(false)}
        />
      )}

      {urlOpen && (
        <form
          onSubmit={handleAddUrl}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setUrlOpen(false);
              textareaRef.current?.focus();
            }
          }}
          className="fade-in mb-2.5 flex flex-col gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center justify-between">
            <label htmlFor="frame-url-input" className="text-xs font-medium text-[var(--text-primary)]">
              Add an HTTPS image reference URL
            </label>
            <button
              type="button"
              onClick={() => {
                setUrlOpen(false);
                setUrlError(null);
              }}
              aria-label="Close URL input"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="frame-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlError(null);
                setUrlInput(e.target.value);
              }}
              placeholder="https://example.com/reference.jpg"
              autoFocus
              className="min-h-[42px] min-w-0 flex-1 border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              className="min-h-[42px] bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
            >
              Attach URL
            </button>
          </div>
          {urlError && <p role="alert" className="text-xs text-[var(--danger)]">{urlError}</p>}
          <p className="text-xs text-[var(--text-muted)]">
            Paste a direct link to an image.
          </p>
        </form>
      )}

      {/* Editorial creative brief composer sheet */}
      <div
        className={`border bg-[var(--bg-surface)] shadow-[var(--shadow-composer)] transition-colors ${
          hasRefinement
            ? "border-[var(--accent)]/60"
            : isWaitingForInput
              ? "border-[var(--border-subtle)]"
              : "border-[var(--border-strong)] focus-within:border-[var(--text-primary)]"
        }`}
      >
        {/* Contextual refinement banner when an existing plate is attached */}
        {hasRefinement && (
          <div className="flex items-center gap-2 border-b border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-hover)]">
            <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Refining in this conversation
          </div>
        )}

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3">
            {attachments.map((att) => (
              <div
                key={att.clientId}
                className={`flex max-w-full items-center gap-2.5 border px-2 py-1.5 text-xs ${
                  att.status === "error"
                    ? "border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-workspace)] text-[var(--text-primary)]"
                }`}
              >
                {att.previewUrl && att.status !== "error" ? (
                  <Thumbnail key={att.previewUrl} src={att.previewUrl} fallback={att.fallbackUrl} className="h-12 w-14" />
                ) : att.kind === "artifact" ? (
                  <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                ) : att.status === "uploading" ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" aria-hidden="true" />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {att.kind === "artifact" ? `Refine: ${att.name}` : att.name}
                  </p>
                  {att.status === "uploading" && (
                    <p className="text-[11px] text-[var(--text-muted)]">Uploading…</p>
                  )}
                  {att.status === "error" && att.error && (
                    <p className="break-words text-xs">{att.error}</p>
                  )}
                  {att.status === "ready" && att.sizeBytes && (
                    <p className="font-mono-meta text-[11px] text-[var(--text-muted)]">{formatBytes(att.sizeBytes)}</p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onRemoveAttachment(att.clientId)}
                  aria-label={`Remove ${att.name}`}
                  className="ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        <label htmlFor="frame-composer-input" className="sr-only">
          Describe what you want to create
        </label>
        <textarea
          ref={textareaRef}
          id="frame-composer-input"
          readOnly={submitting}
          aria-describedby="frame-help"
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={MAX_PROMPT_CHARS + 50}
          placeholder={
            isWaitingForInput
              ? "Draft a follow-up…"
              : hasRefinement
                ? "What would you change?"
                : "Describe your idea…"
          }
          className="block max-h-[168px] w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-base leading-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-base"
        />

        <div className="brief-tools flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,audio/mpeg,audio/wav"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) onAttachFile(file);
              }}
            />
            <button
              type="button"
              disabled={!canAttachMore || disabled}
              onClick={() => fileInputRef.current?.click()}
              aria-label={`Attach media reference (image, video, or audio, up to ${formatBytes(maxUploadBytes)})`}
              title="Attach image, video, or audio reference"
              className="inline-flex h-10 w-10 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            </button>
            {onSettingsChange && (
              <button
                type="button"
                aria-expanded={controlsOpen}
                onClick={() => setControlsOpen((o) => !o)}
                aria-label="Studio generation controls"
                title="Model, aspect ratio, resolution, duration & review settings"
                className={`relative inline-flex h-10 items-center justify-center gap-1 px-2 text-xs transition-colors hover:bg-[var(--bg-subtle)] ${
                  activeSettingsCount > 0 ? "text-[var(--accent)] font-medium" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                {activeSettingsCount > 0 && (
                  <span className="font-mono-meta text-[10px]">{activeSettingsCount}</span>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={!canAttachMore || disabled}
              onClick={() => {
                setUrlOpen((open) => !open);
                setUrlError(null);
              }}
              aria-expanded={urlOpen}
              aria-label="Attach image reference URL"
              title="Add HTTPS image URL"
              className="inline-flex h-10 w-10 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </button>
            {onSaveRecipe && value.trim().length > 0 && (
              <button
                type="button"
                onClick={onSaveRecipe}
                aria-label="Save brief as recipe"
                title="Save brief as reusable recipe"
                className="inline-flex h-10 w-10 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
              >
                <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-[var(--border-subtle)] sm:inline-block" />

            {/* Lightweight honest intent hint (Auto / Image / Video) */}
            <div role="group" aria-label="Creative intent" className="flex items-center">
              {INTENTS.map((item) => {
                const active = intent === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onIntentChange(item.id)}
                    title={
                      item.id === "auto"
                        ? "Let the fal Agent decide the best modality"
                        : `Frame your brief as a ${item.label.toLowerCase()} request`
                    }
                    className={`min-h-[34px] px-2.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                        : "text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {promptLength > MAX_PROMPT_CHARS * 0.85 && (
              <span
                className={`font-mono-meta ml-2 text-xs ${
                  promptLength > MAX_PROMPT_CHARS ? "text-[var(--danger)]" : "text-[var(--text-muted)]"
                }`}
              >
                {promptLength}/{MAX_PROMPT_CHARS}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!canSend}
            onClick={onSubmit}
            aria-label="Send prompt"
            title={disabledReason || "Send prompt"}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-muted)]"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <>
                <span className="hidden sm:inline">Send</span>
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-[var(--text-muted)]">
        <span id="frame-help">
          {disabledReason || "Sent to fal · Generation uses credits."}
        </span>
        {!disabledReason && <span className="hidden sm:pointer-fine:inline">Enter to send · Shift+Enter newline</span>}
      </div>
    </div>
  );
}
