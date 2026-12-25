"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Square } from "lucide-react";
import type { ResponseSnapshotDTO } from "@/lib/shared/contracts";
import { formatElapsed, formatStatusLabel, isActiveStatus } from "@/lib/shared/presentation";

interface ActivityIndicatorProps {
  response: ResponseSnapshotDTO;
  onStop: (responseId: string) => void;
  onRecover: (responseId: string) => void;
  busyAction?: boolean;
}

export function ActivityIndicator({ response, onStop, onRecover, busyAction = false }: ActivityIndicatorProps) {
  const active = isActiveStatus(response.status);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);

  const activeOp = [...response.operations].reverse().find((op) => op.status === "running" || op.status === "queued");
  const isInterrupted = response.observationState === "interrupted" && active;
  const label = response.hasPendingSubmission ? "Paused after your answer"
    : response.status === "waiting_for_input" && !isInterrupted ? "Waiting for you"
    : isInterrupted
    ? "Connection interrupted. Your generation may still be running."
    : activeOp?.label && !/[_/]/.test(activeOp.label) && response.status === "in_progress"
      ? activeOp.label
      : formatStatusLabel(response.status, response.observationState);

  const elapsed = formatElapsed(response.startedAt, response.completedAt, nowMs);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            isInterrupted || response.observationState === "pending_submission"
              ? "bg-[var(--warning)]"
              : response.status === "failed"
                ? "bg-[var(--danger)]"
                : active
                  ? "activity-pulse bg-[var(--accent)]"
                  : "bg-[var(--text-muted)]"
          }`}
        />
        <span className="text-sm font-medium text-[var(--text-primary)]">{label}</span>
        {elapsed && active && (
          <span aria-live="off" className="font-mono-meta shrink-0 text-xs text-[var(--text-muted)]">{elapsed}</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {(isInterrupted || response.canRecover) && (!response.hasPendingSubmission || !response.pendingInputs.length) && (
          <button
            type="button"
            disabled={busyAction}
            onClick={() => onRecover(response.localId)}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--text-primary)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {response.hasPendingSubmission ? "Resume with saved answer" : response.providerResponseId ? "Reconnect" : "Recover"}
          </button>
        )}
        {response.canCancel && response.status !== "cancelling" && (
          <button
            type="button"
            disabled={busyAction}
            onClick={() => onStop(response.localId)}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] disabled:opacity-50"
          >
            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
