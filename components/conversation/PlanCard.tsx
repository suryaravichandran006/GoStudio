"use client";

import React, { useState } from "react";
import { Check, ListChecks, Play, Plus, Trash2 } from "lucide-react";
import type { PlanBlockDTO, PlanStepDTO } from "@/lib/shared/contracts";

interface PlanCardProps {
  plan: PlanBlockDTO;
  disabled?: boolean;
  onSave: (
    planId: string,
    payload: { expectedRevision: number; title?: string; steps: PlanStepDTO[] },
  ) => Promise<void>;
  onRun: (planId: string, expectedRevision: number) => Promise<void>;
}

export function PlanCard({ plan, disabled = false, onSave, onRun }: PlanCardProps) {
  const [title, setTitle] = useState(plan.title ?? "Creative plan");
  const [steps, setSteps] = useState<PlanStepDTO[]>(plan.steps);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    const cleaned = steps.map((s) => ({ ...s, label: s.label.trim() })).filter((s) => s.label.length > 0);
    if (cleaned.length === 0) {
      setError("Keep at least one step in the plan.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(plan.id, { expectedRevision: plan.revision, title: title.trim() || undefined, steps: cleaned });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan.");
    } finally {
      setBusy(false);
    }
  };

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    try {
      await onRun(plan.id, plan.revision);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run plan.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Editable creative plan"
      className="border border-[var(--border-strong)] border-l-[3px] border-l-[var(--text-primary)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono-meta flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            <ListChecks className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Plan · rev {plan.revision}
          </p>
          {editing ? (
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              aria-label="Plan title"
              className="font-display mt-1 min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-2xl text-[var(--text-primary)]"
            />
          ) : (
            <h3 className="font-display mt-1 text-2xl leading-tight text-[var(--text-primary)]">
              {title}
            </h3>
          )}
        </div>
        {!editing && (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => setEditing(true)}
            className="min-h-[34px] border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            Edit plan
          </button>
        )}
      </div>

      <ol className="mt-4 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
        {steps.map((step, index) => (
          <li key={step.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <span className="font-mono-meta mt-0.5 text-[11px] text-[var(--text-muted)]">
                {String(index + 1).padStart(2, "0")}
              </span>
              {editing ? (
                <input
                  type="text"
                  value={step.label}
                  onChange={(e) =>
                    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, label: e.target.value } : s)))
                  }
                  aria-label={`Step ${index + 1} label`}
                  className="min-h-[36px] min-w-0 flex-1 border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-2.5 text-sm text-[var(--text-primary)]"
                />
              ) : (
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)]">{step.label}</p>
                  {step.detail && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{step.detail}</p>}
                  {step.endpointId && (
                    <p className="font-mono-meta mt-0.5 text-[10px] text-[var(--text-muted)]">
                      {step.endpointId}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
              {editing ? (
                <>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={step.requiresApproval}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, i) => (i === index ? { ...s, requiresApproval: e.target.checked } : s)),
                        )
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent)]"
                    />
                    Confirm
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove step ${index + 1}`}
                    onClick={() => setSteps((prev) => prev.filter((_, i) => i !== index))}
                    className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : (
                step.requiresApproval && (
                  <span className="font-mono-meta border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.06em] text-[var(--accent)]">
                    Approval
                  </span>
                )
              )}
            </div>
          </li>
        ))}
      </ol>

      {editing && (
        <button
          type="button"
          onClick={() =>
            setSteps((prev) => [
              ...prev,
              {
                id: `step-${Date.now()}`,
                label: "New step",
                modelPinned: false,
                requiresApproval: true,
              },
            ])
          }
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add step
        </button>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="inline-flex min-h-[40px] items-center gap-1.5 bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--bg-surface)] hover:bg-[var(--accent)] disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {busy ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setTitle(plan.title ?? "Creative plan");
                setSteps(plan.steps);
                setEditing(false);
                setError(null);
              }}
              className="min-h-[40px] border border-[var(--border-subtle)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => void handleRun()}
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {busy ? "Starting…" : "Run plan"}
          </button>
        )}
      </div>
    </section>
  );
}
