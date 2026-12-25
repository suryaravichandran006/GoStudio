"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, Link2, Paperclip, Sparkles, X, Loader2 } from "lucide-react";
import { MAX_ATTACHMENTS, MAX_PROMPT_CHARS, validateReferenceUrl } from "@/lib/shared/validation";
import { formatBytes } from "@/lib/shared/presentation";

export interface DraftAttachment {
  clientId: string;
  kind: "upload" | "url" | "artifact";
  name: string;
  status: "ready" | "uploading" | "error";
  uploadId?: string;
  artifactId?: string;
  url?: string;
  previewUrl?: string;
  sizeBytes?: number;
  error?: string;
  isObjectUrl?: boolean;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: DraftAttachment[];
  onAttachFile: (file: File) => void;
  onAttachUrl: (url: string) => void;
  onRemoveAttachment: (clientId: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  disabledReason?: string | null;
  submitting?: boolean;
  isWaitingForInput?: boolean;
  maxUploadBytes: number;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function Composer({
  value,
  onChange,
  attachments,
  onAttachFile,
  onAttachUrl,
  onRemoveAttachment,
  onSubmit,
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
  const [isDragging, setIsDragging] = useState(false);

  // Auto-grow textarea between 1 and ~6 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value, textareaRef]);

  const hasUploading = attachments.some((a) => a.status === "uploading");
  const hasUploadError = attachments.some((a) => a.status === "error");
  const canAttachMore = !disabled && !submitting && attachments.length < MAX_ATTACHMENTS;
  const canSend =
    !urlOpen &&
    !disabled &&
    !submitting &&
    !hasUploading &&
    !hasUploadError &&
    value.trim().length > 0 &&
    value.length <= MAX_PROMPT_CHARS;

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
      className="relative"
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
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[12px] border-2 border-dashed border-[var(--accent)] bg-[var(--bg-surface)]/95 text-sm font-medium text-[var(--accent)]">
          Drop a PNG, JPEG, or WebP image to attach
        </div>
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
          className="mb-2 flex flex-col gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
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
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
              className="min-h-[44px] min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-md bg-[var(--accent)] px-3.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              Attach URL
            </button>
          </div>
          {urlError && <p role="alert" className="text-xs text-[var(--danger)]">{urlError}</p>}
          <p className="text-xs text-[var(--text-muted)]">
            Direct image links only. Pages cannot be scraped.
          </p>
        </form>
      )}

      <div
        className={`rounded-[12px] border bg-[var(--bg-surface)] transition-colors ${
          isWaitingForInput
            ? "border-[var(--border-subtle)] opacity-80"
            : "border-[var(--border-subtle)] focus-within:border-[var(--accent)]"
        }`}
      >
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {attachments.map((att) => (
              <div
                key={att.clientId}
                className={`flex max-w-full items-center gap-2 rounded-md border px-2 py-1.5 text-xs ${
                  att.status === "error"
                    ? "border-[var(--danger)]/50 bg-[var(--danger-bg)] text-[var(--danger)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-workspace)] text-[var(--text-primary)]"
                }`}
              >
                {att.previewUrl && att.status !== "error" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="h-7 w-7 shrink-0 rounded object-cover"
                  />
                ) : att.kind === "artifact" ? (
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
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
                    <p className="text-[11px] text-[var(--text-muted)]">{formatBytes(att.sizeBytes)}</p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onRemoveAttachment(att.clientId)}
                  aria-label={`Remove ${att.name}`}
                  className="ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
              ? "Answer the question above to continue this task…"
              : "Describe what you want to create…"
          }
          className="block max-h-[168px] w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-base leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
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
              aria-label={`Attach image (PNG, JPEG, or WebP, up to ${formatBytes(maxUploadBytes)})`}
              title={`Attach image (max ${formatBytes(maxUploadBytes)})`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!canAttachMore || disabled}
              onClick={() => {
                setUrlOpen((open) => !open);
                setUrlError(null);
              }}
              aria-label="Attach image reference URL"
              title="Add image URL"
              className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </button>
            {value.length > MAX_PROMPT_CHARS * 0.85 && (
              <span
                className={`ml-2 text-xs tabular-nums ${
                  value.length > MAX_PROMPT_CHARS ? "text-[var(--danger)]" : "text-[var(--text-muted)]"
                }`}
              >
                {value.length}/{MAX_PROMPT_CHARS}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!canSend}
            onClick={onSubmit}
            aria-label="Send prompt"
            title={disabledReason || "Send prompt"}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-hover)] disabled:text-[var(--text-muted)]"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--text-muted)]">
        <span id="frame-help">
          {disabledReason || "Prompts and references go to fal. Generation uses credits."}
        </span>
        {!disabledReason && <span className="hidden sm:pointer-fine:inline">Enter to send · Shift+Enter newline</span>}
      </div>
    </div>
  );
}
