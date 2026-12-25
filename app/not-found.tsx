import Link from "next/link";
import { BrandMark } from "@/components/primitives/BrandMark";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-workspace)] px-6 text-center">
      <div className="max-w-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-card)]">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <h1 className="font-display mt-5 text-3xl text-[var(--text-primary)]">
          Conversation not found
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          This conversation may have been removed from your history or belongs to a different browser session.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-5 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
          >
            Start a new frame
          </Link>
        </div>
      </div>
    </main>
  );
}
