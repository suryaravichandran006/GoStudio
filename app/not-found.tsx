import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--text-muted)]">FRAME</p>
        <h1 className="mt-3 text-xl font-medium text-[var(--text-primary)]">Conversation not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          This conversation may have been removed from your history or belongs to a different browser session.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Start a new frame
          </Link>
        </div>
      </div>
    </main>
  );
}
