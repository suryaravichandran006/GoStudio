"use client";

import React, { useState } from "react";
import { Check, HelpCircle, ShieldAlert } from "lucide-react";
import type { AnswerInputPayload, PendingInputDTO } from "@/lib/shared/contracts";

interface PendingInputCardProps {
  pendingInput: PendingInputDTO;
  disabled?: boolean;
  hasPendingSubmission?: boolean;
  onSubmit: (answer: AnswerInputPayload) => Promise<void>;
  onRecover?: () => Promise<void>;
}

export function PendingInputCard({
  pendingInput,
  disabled = false,
  hasPendingSubmission = false,
  onSubmit,
  onRecover,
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

  if (hasPendingSubmission && onRecover) {
    return (
      <div className="border-l-2 border-[var(--warning)] bg-[var(--warning-bg)] p-4 sm:p-5">
        <p className="text-sm font-medium text-[var(--text-primary)]">Answer saved; resume needed</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
          Your previous response was saved by the provider, but resuming execution needs a retry. This will not start a new job.
        </p>
        <button
          type="button"
          disabled={isBusy}
          onClick={async () => {
            setSubmitting(true);
            try {
              await onRecover();
            } finally {
              setSubmitting(false);
            }
          }}
          className="mt-3.5 inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)] disabled:opacity-50"
        >
          {submitting ? "Resuming…" : "Resume with saved answer"}
        </button>
      </div>
    );
  }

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
        className="border border-[var(--border-subtle)] border-l-[3px] border-l-[var(--accent)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-1 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-mono-meta text-[11px] uppercase tracking-[0.08em] text-[var(--accent)]">
              Awaiting approval
            </p>
            <h3 className="font-display text-2xl leading-tight text-[var(--text-primary)]">
              {approval.title}
            </h3>
            {approval.description && (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{approval.description}</p>
            )}
            {approval.target && (
              <p className="font-mono-meta text-xs text-[var(--text-muted)]">Target · {approval.target}</p>
            )}
            {approval.costNote && (
              <p className="text-xs text-[var(--text-muted)]">{approval.costNote}</p>
            )}
            {localError && <p role="alert" className="text-xs text-[var(--danger)]">{localError}</p>}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {approval.allowApprove && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDecision("approve")}
                  className="inline-flex min-h-[42px] items-center gap-1.5 bg-[var(--accent)] px-5 text-sm font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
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
                  className="inline-flex min-h-[42px] items-center border border-[var(--border-strong)] px-5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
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
        const a = answers[i]!;
        if (a.selectedOptionIds.length === 0 && !a.freeText) {
          setLocalError("Please choose an option or enter an answer for every question.");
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
        className="border border-[var(--border-subtle)] border-l-[3px] border-l-[var(--accent)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
      >
        <div className="flex items-start gap-3">
          <HelpCircle className="mt-1 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <p className="font-mono-meta text-[11px] uppercase tracking-[0.08em] text-[var(--accent)]">
                Creative direction needed
              </p>
              <h3 className="font-display mt-1 text-2xl leading-tight text-[var(--text-primary)]">
                One detail before I continue
              </h3>
              {pendingInput.prompt && (
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">{pendingInput.prompt}</p>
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
                            className={`flex min-h-[44px] flex-col items-start border px-3.5 py-2.5 text-left transition-colors disabled:opacity-50 ${
                              checked
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-workspace)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <span className="text-sm font-medium text-[var(--text-primary)]">{opt.label}</span>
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
                      disabled={isBusy}
                      value={freeText[q.id] ?? ""}
                      onChange={(e) => {
                        setLocalError(null);
                        setFreeText((prev) => ({ ...prev, [q.id]: e.target.value }));
                      }}
                      placeholder={q.options.length > 0 ? "Or add your own direction…" : "Type your answer…"}
                      className="mt-1 min-h-[44px] w-full border border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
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
                className="inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-5 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)] disabled:opacity-50"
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
    <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-secondary)]">
      {pendingInput.prompt || "The agent asked for input that this version of FRAME cannot render yet."}
    </div>
  );
}
