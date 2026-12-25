"use client";

import React, { useState } from "react";
import { Check, HelpCircle, ShieldAlert } from "lucide-react";
import type { AnswerInputPayload, PendingInputDTO } from "@/lib/shared/contracts";

interface PendingInputCardProps {
  pendingInput: PendingInputDTO;
  disabled?: boolean;
  onSubmit: (answer: AnswerInputPayload) => Promise<void>;
}

export function PendingInputCard({
  pendingInput,
  disabled = false,
  onSubmit,
}: PendingInputCardProps) {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [freeText, setFreeText] = useState<Record<string, string>>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isBusy = disabled || submitting;

  const toggleOption = (questionId: string, optionId: string, allowMultiple: boolean) => {
    setLocalError(null);
    setSelected((prev) => {
      const current = prev[questionId] ?? [];
      if (!allowMultiple) {
        return { ...prev, [questionId]: current.includes(optionId) ? [] : [optionId] };
      }
      return {
        ...prev,
        [questionId]: current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId],
      };
    });
  };

  if (pendingInput.kind === "approval" && pendingInput.approval) {
    const approval = pendingInput.approval;
    const handleDecision = async (decision: "approve" | "reject") => {
      setLocalError(null);
      setSubmitting(true);
      try {
        await onSubmit({
          kind: "approval",
          inputId: pendingInput.inputId,
          decision,
        });
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Could not submit your decision.");
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <section
        aria-label="Approval requested"
        className="rounded-[12px] border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">{approval.title}</h3>
            {approval.description && (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{approval.description}</p>
            )}
            {approval.target && (
              <p className="text-xs text-[var(--text-muted)]">Target: {approval.target}</p>
            )}
            <p className="text-xs text-[var(--text-secondary)]">{approval.costNote ?? "Approving this step may use additional credits."}</p>
            {localError && <p role="alert" className="text-xs text-[var(--danger)]">{localError}</p>}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {approval.allowApprove && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDecision("approve")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Approve
                </button>
              )}
              {approval.allowReject && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDecision("reject")}
                  className="inline-flex min-h-[40px] items-center rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  Reject
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (pendingInput.kind === "question") {
    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setLocalError(null);
      const answers = pendingInput.questions.map((q) => ({
        questionId: q.id,
        selectedOptionIds: selected[q.id] ?? [],
        freeText: (freeText[q.id] ?? "").trim() || undefined,
      }));

      for (let i = 0; i < pendingInput.questions.length; i++) {
        const q = pendingInput.questions[i]!;
        const a = answers[i]!;
        if (a.selectedOptionIds.length === 0 && !a.freeText) {
          setLocalError("Please choose an option or enter an answer for every question.");
          return;
        }
        if (q.allowFreeText && !a.freeText && a.selectedOptionIds.length === 0) {
          setLocalError("Please answer before continuing.");
          return;
        }
      }

      setSubmitting(true);
      try {
        await onSubmit({
          kind: "question",
          inputId: pendingInput.inputId,
          answers,
        });
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Could not submit your answer.");
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <form
        onSubmit={handleSubmit}
        aria-label="Clarification requested"
        className="rounded-[12px] border border-[var(--accent)]/35 bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-start gap-2.5">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <h3 className="text-sm font-medium text-[var(--text-primary)]">One detail before I continue</h3>
              {pendingInput.prompt && (
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{pendingInput.prompt}</p>
              )}
            </div>

            {pendingInput.questions.map((q) => {
              const current = selected[q.id] ?? [];
              return (
                <fieldset key={q.id} className="space-y-2">
                  <legend className="text-sm font-medium text-[var(--text-primary)]">
                    {q.prompt}
                    {q.allowMultiple && (
                      <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">(Select all that apply)</span>
                    )}
                  </legend>
                  {q.options.length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1">
                      {q.options.map((opt) => {
                        const checked = current.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isBusy}
                            aria-pressed={checked}
                            onClick={() => toggleOption(q.id, opt.id, q.allowMultiple)}
                            className={`flex min-h-[40px] flex-col items-start rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                              checked
                                ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-workspace)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <span className="text-sm font-medium">{opt.label}</span>
                            {opt.description && (
                              <span className="mt-0.5 text-xs text-[var(--text-muted)]">{opt.description}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {q.allowFreeText && (
                    <input
                      type="text"
                      maxLength={1000}
                      aria-label={q.prompt}
                      disabled={isBusy}
                      value={freeText[q.id] ?? ""}
                      onChange={(e) => {
                        setLocalError(null);
                        setFreeText((prev) => ({ ...prev, [q.id]: e.target.value }));
                      }}
                      placeholder={q.options.length > 0 ? "Or add your own answer…" : "Type your answer…"}
                      className="mt-1 min-h-[40px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                  )}
                </fieldset>
              );
            })}

            {localError && <p role="alert" className="text-xs text-[var(--danger)]">{localError}</p>}

            <div className="pt-1">
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex min-h-[40px] items-center rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {submitting ? "Sending answer…" : "Continue"}
              </button>
            </div>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-secondary)]">
      {pendingInput.prompt || "The agent asked for input that this version of FRAME cannot render yet."}
    </div>
  );
}
