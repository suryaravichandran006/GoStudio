import React from "react";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span
        aria-hidden="true"
        className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center"
      >
        <span className="absolute left-0 top-0 h-2 w-2 border-l-[1.75px] border-t-[1.75px] border-[var(--accent)]" />
        <span className="absolute right-0 top-0 h-2 w-2 border-r-[1.75px] border-t-[1.75px] border-[var(--text-primary)]" />
        <span className="absolute bottom-0 left-0 h-2 w-2 border-b-[1.75px] border-l-[1.75px] border-[var(--text-primary)]" />
        <span className="absolute bottom-0 right-0 h-2 w-2 border-b-[1.75px] border-r-[1.75px] border-[var(--text-primary)]" />
      </span>
      {!compact && (
        <span className="text-[14px] font-semibold tracking-[0.18em] text-[var(--text-primary)]">
          FRAME
        </span>
      )}
    </span>
  );
}
