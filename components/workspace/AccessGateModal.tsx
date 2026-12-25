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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <div className="flex items-center gap-2 text-[var(--accent)]">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <span className="text-xs font-medium uppercase tracking-[0.12em]">Access gate</span>
        </div>
        <h2 className="mt-3 text-lg font-medium text-[var(--text-primary)]">Enter demo access code</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          This studio uses a shared fal API credit budget. Enter the access code provided with the submission to run generations.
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
          className="mt-4 min-h-[42px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
        {error && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{error}</p>}

        <button
          type="submit"
          disabled={submitting || !code.trim()}
          className="mt-4 min-h-[42px] w-full rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {submitting ? "Checking…" : "Unlock studio"}
        </button>
      </form>
    </div>
  );
}
