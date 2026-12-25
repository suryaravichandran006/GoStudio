import React from "react";

interface BrandMarkProps {
  compact?: boolean;
  size?: "sm" | "md";
}

/**
 * Swiss-inspired viewfinder aperture mark with a single vermilion registration dot.
 * Legible at favicon (16px), mobile header, and desktop rail sizes.
 */
export function BrandMark({ compact = false, size = "md" }: BrandMarkProps) {
  const boxClass = size === "sm" ? "h-5 w-5" : "h-6 w-6";
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        aria-hidden="true"
        className={`relative inline-flex ${boxClass} shrink-0 items-center justify-center bg-[var(--text-primary)]`}
      >
        <svg viewBox="0 0 24 24" className="h-full w-full" fill="none">
          <path
            d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"
            stroke="#F6F3EC"
            strokeWidth="1.9"
            strokeLinecap="square"
          />
          <circle cx="12" cy="12" r="2.75" fill="#C83E26" />
        </svg>
      </span>
      {!compact && (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-[0.2em] text-[var(--text-primary)]">
            FRAME
          </span>
          <span className="font-mono-meta text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            studio
          </span>
        </span>
      )}
    </span>
  );
}
