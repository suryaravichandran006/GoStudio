"use client";

import React, { useEffect, useState } from "react";
import { Plus, X, MoreHorizontal, Pencil, Trash2, Check } from "lucide-react";
import type { ConversationSummaryDTO, SessionStatusDTO } from "@/lib/shared/contracts";
import { groupConversationsByDate } from "@/lib/shared/presentation";
import { BrandMark } from "@/components/primitives/BrandMark";

interface HistorySidebarProps {
  conversations: ConversationSummaryDTO[];
  activeId: string | null;
  session: SessionStatusDTO | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onArchiveConversation: (id: string) => Promise<void>;
}

export function HistorySidebar({
  conversations,
  activeId,
  session,
  mobileOpen,
  onCloseMobile,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onArchiveConversation,
}: HistorySidebarProps) {
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);

  useEffect(() => {
    if (!mobileOpen && !editingId && !confirmArchiveId && !menuId) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editingId) setEditingId(null);
      else if (confirmArchiveId) setConfirmArchiveId(null);
      else if (menuId) setMenuId(null);
      else onCloseMobile();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [mobileOpen, onCloseMobile, editingId, confirmArchiveId, menuId]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const desktop = window.matchMedia("(min-width: 1024px)");
    const close = () => { if (desktop.matches) closeRef.current?.click(); };
    desktop.addEventListener("change", close);
    return () => {
      desktop.removeEventListener("change", close);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [mobileOpen]);

  const groups = groupConversationsByDate(conversations);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)]">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <BrandMark />
        <button
          type="button"
          onClick={onCloseMobile}
          ref={closeRef}
          aria-label="Close navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className="flex min-h-[40px] w-full items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
        >
          <Plus className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          New conversation
        </button>
      </div>

      <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2 pb-4">
        {groups.length === 0 ? (
          <p className="px-3 py-6 text-xs text-[var(--text-muted)]">No conversations yet.</p>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.label}>
                <h2 className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  {group.label}
                </h2>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const selected = item.localId === activeId;
                    const isEditing = editingId === item.localId;
                    const isConfirming = confirmArchiveId === item.localId;

                    if (isEditing) {
                      return (
                        <li key={item.localId} className="px-1">
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (editTitle.trim()) {
                                await onRenameConversation(item.localId, editTitle.trim());
                              }
                              setEditingId(null);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              maxLength={100}
                              autoFocus
                              aria-label="Rename conversation"
                              className="h-8 min-w-0 flex-1 rounded-md border border-[var(--accent)] bg-[var(--bg-workspace)] px-2 text-xs text-[var(--text-primary)]"
                            />
                            <button
                              type="submit"
                              aria-label="Save title"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--accent)] hover:bg-[var(--bg-hover)]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </form>
                        </li>
                      );
                    }

                    if (isConfirming) {
                      return (
                        <li
                          key={item.localId}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs"
                        >
                          <p className="text-[var(--text-secondary)]">
                            Remove from FRAME history? Provider data is not deleted.
                          </p>
                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onArchiveConversation(item.localId);
                                setConfirmArchiveId(null);
                              }}
                              className="rounded bg-[var(--danger)]/20 px-2 py-1 font-medium text-[var(--danger)] hover:bg-[var(--danger)]/30"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId(null)}
                              className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={item.localId} className="group relative">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectConversation(item.localId);
                            onCloseMobile();
                            setMenuId(null);
                          }}
                          aria-current={selected ? "page" : undefined}
                          title={item.title}
                          className={`relative flex min-h-[38px] w-full items-center gap-2 rounded-md py-1.5 pl-3 pr-9 text-left text-[13px] transition-colors ${
                            selected
                              ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {selected && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-full bg-[var(--accent)]"
                            />
                          )}
                          {item.hasActiveResponse && (
                            <span
                              aria-label="Active generation"
                              className="activity-dot h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                            />
                          )}
                          <span className="truncate">{item.title}</span>
                        </button>

                        <button
                          type="button"
                          aria-label={`Options for ${item.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuId(menuId === item.localId ? null : item.localId);
                          }}
                          className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-[var(--text-muted)] pointer-fine:opacity-0 transition-opacity hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:opacity-100 group-hover:opacity-100"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {menuId === item.localId && (
                          <div className="absolute right-1 top-9 z-30 w-40 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-lg">
                            <button
                              type="button"
                              onClick={() => {
                                setEditTitle(item.title);
                                setEditingId(item.localId);
                                setMenuId(null);
                              }}
                              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Rename
                            </button>
                            <button
                              type="button"
                              disabled={item.hasActiveResponse}
                              title={item.hasActiveResponse ? "Finish or stop the active generation first" : undefined}
                              onClick={() => {
                                setConfirmArchiveId(item.localId);
                                setMenuId(null);
                              }}
                              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              {item.hasActiveResponse ? "Active request" : "Remove from history"}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>

      <div className="shrink-0 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)]">
        {session ? (
          session.configured ? (
            <div className="space-y-0.5">
              <p className="text-[var(--text-secondary)]">Session-scoped history</p>
              <p className="tabular-nums">
                {session.limits.sessionStartsUsed} of {session.limits.sessionDailyStartLimit} starts today
              </p>
            </div>
          ) : (
            <p className="text-[var(--text-secondary)]">History stays in this browser session.</p>
          )
        ) : (
          <p>Connecting session…</p>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden h-dvh w-[256px] shrink-0 border-r border-[var(--border-subtle)] lg:block">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Conversation history"
        >
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-dvh w-[280px] max-w-[85vw] border-r border-[var(--border-subtle)]">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
