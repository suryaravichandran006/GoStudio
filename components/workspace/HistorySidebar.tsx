"use client";

import { Thumbnail } from "@/components/media/Thumbnail";

import React, { useEffect, useState } from "react";
import { Plus, X, MoreHorizontal, Pencil, Trash2, Check, Bookmark, LayoutGrid, MessageSquare, User } from "lucide-react";
import type { ConversationSummaryDTO, SessionStatusDTO } from "@/lib/shared/contracts";
import { groupConversationsByDate } from "@/lib/shared/presentation";
import { BrandMark } from "@/components/primitives/BrandMark";

export type WorkspaceView = "studio" | "library" | "recipes";

interface HistorySidebarProps {
  conversations: ConversationSummaryDTO[];
  activeId: string | null;
  activeView: WorkspaceView;
  recipeCount: number;
  session: SessionStatusDTO | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onArchiveConversation: (id: string) => Promise<void>;
  onOpenAccount?: () => void;
}

export function HistorySidebar({
  conversations,
  activeId,
  activeView,
  recipeCount,
  session,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onArchiveConversation,
  onOpenAccount,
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
      <div className="flex h-16 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            onSelectView("studio");
            onCloseMobile();
          }}
          className="text-left focus-visible:outline-offset-4"
          aria-label="FRAME Studio home"
        >
          <BrandMark />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          ref={closeRef}
          aria-label="Close navigation menu"
          className="inline-flex h-10 w-10 items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="px-3.5 pb-3">
        <button
          type="button"
          onClick={() => {
            onSelectView("studio");
            onNewConversation();
            onCloseMobile();
          }}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 bg-[var(--text-primary)] px-3.5 text-sm font-medium text-[var(--bg-surface)] transition-colors hover:bg-[var(--accent)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New brief
        </button>
      </div>

      {/* Compact workspace view tabs */}
      <div className="flex flex-col gap-0.5 border-b border-[var(--border-subtle)] px-2.5 pb-3">
        <button
          type="button"
          onClick={() => {
            onSelectView("studio");
            onCloseMobile();
          }}
          aria-current={activeView === "studio" ? "page" : undefined}
          className={`flex min-h-[42px] items-center gap-2.5 px-2.5 text-[13px] font-medium transition-colors ${
            activeView === "studio"
              ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold [&_svg]:text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          <span>Studio</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onSelectView("library");
            onCloseMobile();
          }}
          aria-current={activeView === "library" ? "page" : undefined}
          className={`flex min-h-[42px] items-center gap-2.5 px-2.5 text-[13px] font-medium transition-colors ${
            activeView === "library"
              ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold [&_svg]:text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          <span>Library</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onSelectView("recipes");
            onCloseMobile();
          }}
          aria-current={activeView === "recipes" ? "page" : undefined}
          className={`flex min-h-[42px] items-center justify-between px-2.5 text-[13px] font-medium transition-colors ${
            activeView === "recipes"
              ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold [&_svg]:text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Bookmark className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>Recipes</span>
          </span>
          {recipeCount > 0 && (
            <span className="font-mono-meta text-[11px] text-[var(--text-muted)]">{recipeCount}</span>
          )}
        </button>
      </div>

      <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2.5 py-3">
        {groups.length === 0 ? (
          <div className="px-2.5 py-4">
            <p className="font-mono-meta text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
              Archive
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
              No conversations yet. Start a brief to build your studio log.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.label}>
                <h2 className="font-mono-meta px-2.5 pb-1.5 text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  {group.label}
                </h2>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const selected = activeView === "studio" && item.localId === activeId;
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
                              className="h-8 min-w-0 flex-1 border border-[var(--accent)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                            />
                            <button
                              type="submit"
                              aria-label="Save title"
                              className="inline-flex h-8 w-8 items-center justify-center text-[var(--accent)] hover:bg-[var(--bg-hover)]"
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
                          className="border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 text-xs"
                        >
                          <p className="leading-snug text-[var(--text-secondary)]">
                            Remove from FRAME history? Provider data is not deleted.
                          </p>
                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onArchiveConversation(item.localId);
                                setConfirmArchiveId(null);
                              }}
                              className="bg-[var(--danger)] px-2.5 py-1 font-medium text-white hover:opacity-90"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId(null)}
                              className="border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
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
                            onSelectView("studio");
                            onSelectConversation(item.localId);
                            onCloseMobile();
                            setMenuId(null);
                          }}
                          aria-current={selected ? "page" : undefined}
                          title={item.title}
                          className={`relative flex min-h-[42px] w-full items-center gap-2.5 py-1.5 pl-2.5 pr-9 text-left text-[13px] transition-colors ${
                            selected
                              ? "bg-[var(--bg-surface)] font-medium text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {selected && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1 left-0 top-1 w-[2px] bg-[var(--accent)]"
                            />
                          )}
                          {item.thumbnailUrl ? (
                            <Thumbnail key={item.thumbnailUrl} src={item.thumbnailUrl} className="size-10" />
                          ) : item.hasActiveResponse ? (
                            <span
                              aria-label="Active generation"
                              className="activity-pulse h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                            />
                          ) : null}
                          <span className="line-clamp-2 leading-snug [overflow-wrap:anywhere]">{item.title}</span>
                        </button>

                        <button
                          type="button"
                          aria-label={`Options for ${item.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuId(menuId === item.localId ? null : item.localId);
                          }}
                          className="absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center text-[var(--text-muted)] pointer-fine:opacity-0 transition-opacity hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:opacity-100 group-hover:opacity-100"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {menuId === item.localId && (
                          <div className="absolute right-1 top-9 z-30 w-44 border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]">
                            <button
                              type="button"
                              onClick={() => {
                                setEditTitle(item.title);
                                setEditingId(item.localId);
                                setMenuId(null);
                              }}
                              className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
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
                              className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-50"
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

      <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] px-4 py-3.5 text-xs text-[var(--text-muted)]">
        {session ? (
          session.configured ? (
            <div className="space-y-0.5">
              <p className="text-[var(--text-secondary)]">
                {session.account ? session.account.displayName : "This browser"}
              </p>
              <p className="font-mono-meta text-[11px]">
                {session.limits.sessionStartsUsed}/{session.limits.sessionDailyStartLimit} starts today
              </p>
            </div>
          ) : (
            <p className="leading-relaxed text-[var(--text-muted)]">
              {session.account ? `Signed in as ${session.account.displayName}` : "History is linked to this browser."}
            </p>
          )
        ) : (
          <p>Connecting session…</p>
        )}
        {onOpenAccount && (
          <button
            type="button"
            onClick={() => {
              onOpenAccount();
              onCloseMobile();
            }}
            className="flex min-h-[34px] w-full items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--text-primary)]"
          >
            <User className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span className="truncate">{session?.account ? "Account & data" : "Account / sync"}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden h-dvh w-[252px] shrink-0 border-r border-[var(--border-subtle)] lg:block">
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
            className="fixed inset-0 bg-[#161513]/55"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-dvh w-[284px] max-w-[85vw] border-r border-[var(--border-strong)] shadow-[var(--shadow-composer)]">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
