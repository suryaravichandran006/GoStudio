"use client";

import React, { useState } from "react";
import { Lock } from "lucide-react";

interface AccessGateModalProps {
  onUnlock: (code: string) => Promise<void>;
}

export function AccessGateModal({ onUnlock }: AccessGateModalProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      await onUnlock(code.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid access code.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Demo access required"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/70 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="fade-in w-full max-w-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-composer)]"
      >
        <div className="flex items-center gap-2 text-[var(--accent)]">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-mono-meta text-[11px] uppercase tracking-[0.12em]">Access gate</span>
        </div>
        <h2 className="font-display mt-3 text-3xl leading-tight text-[var(--text-primary)]">
          Enter studio access code
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          This studio uses a shared fal credit budget. Enter the access code provided for review to unlock generation.
        </p>

        <label htmlFor="demo-access-code" className="sr-only">
          Demo access code
        </label>
        <input
          id="demo-access-code"
          type="password"
          value={code}
          onChange={(e) => {
            setError(null);
            setCode(e.target.value);
          }}
          placeholder="Access code"
          autoFocus
          className="mt-4 min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
        {error && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{error}</p>}

        <button
          type="submit"
          disabled={submitting || !code.trim()}
          className="mt-4 min-h-[44px] w-full bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {submitting ? "Checking…" : "Unlock studio"}
        </button>
      </form>
    </div>
  );
}
