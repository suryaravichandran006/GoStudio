"use client";

import { useEffect } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/primitives/BrandMark";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("FRAME UI error boundary:", error.message);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-workspace)] px-6 text-center">
      <div className="max-w-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-card)]">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <h1 className="font-display mt-5 text-3xl text-[var(--text-primary)]">
          Something interrupted this frame
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          Your saved conversations and active generations remain safely on the server. Reload this view or return to the studio desk.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="min-h-[42px] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[42px] items-center border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            Back to studio
          </Link>
        </div>
      </div>
    </main>
  );
}
