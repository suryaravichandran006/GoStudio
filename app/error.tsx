"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("FRAME UI error boundary:", error.digest ?? "unknown");
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--text-muted)]">FRAME</p>
        <h1 className="mt-3 text-xl font-medium text-[var(--text-primary)]">Something interrupted this view</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          Your saved conversations and active generations stay on the server. Try reloading this view or return to the studio.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-md border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            Back to studio
          </Link>
        </div>
      </div>
    </main>
  );
}
