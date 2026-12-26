"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Link2, Share2, Trash2, X } from "lucide-react";
import type { ShareLinkDTO } from "@/lib/shared/contracts";
import { createShareLink, getShareLink, revokeShareLink } from "@/lib/client/api";

interface ShareModalProps {
  conversationId: string;
  conversationTitle: string;
  onClose: () => void;
}

export function ShareModal({ conversationId, conversationTitle, onClose }: ShareModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [share, setShare] = useState<ShareLinkDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    let cancelled = false;
    void getShareLink(conversationId)
      .then((res) => {
        if (!cancelled) setShare(res);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load share status.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
    };
  }, [conversationId, onClose]);

  const fullUrl = share ? `${typeof window !== "undefined" ? window.location.origin : ""}${share.url}` : "";

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await createShareLink(conversationId);
      setShare(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create share link.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    setError(null);
    try {
      await revokeShareLink(conversationId);
      setShare(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke share link.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!fullUrl) return;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed — select and copy the link manually.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share conversation for review"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="fade-in w-full max-w-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-composer)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono-meta flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-[var(--accent)]">
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              Team review
            </p>
            <h2 className="font-display mt-1 text-3xl leading-tight text-[var(--text-primary)]">
              Share review link
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          Anyone with this link can view &ldquo;{conversationTitle}&rdquo; and leave review comments. They cannot generate media, spend credits, or view other conversations.
        </p>

        {loading ? (
          <p className="mt-5 text-sm text-[var(--text-muted)]">Checking link…</p>
        ) : share ? (
          <div className="mt-5 space-y-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={fullUrl}
                aria-label="Shareable review URL"
                className="font-mono-meta min-h-[40px] min-w-0 flex-1 border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 bg-[var(--text-primary)] px-3 text-xs font-medium text-[var(--bg-surface)] hover:bg-[var(--accent)]"
              >
                {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span className="font-mono-meta">
                {share.commentCount} {share.commentCount === 1 ? "comment" : "comments"}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRevoke()}
                className="inline-flex items-center gap-1 text-[var(--danger)] hover:underline disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Revoke link
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCreate()}
            className="mt-5 inline-flex min-h-[42px] w-full items-center justify-center gap-2 bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            {busy ? "Creating link…" : "Create read-only review link"}
          </button>
        )}

        {error && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
