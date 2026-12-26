"use client";

import React, { useEffect, useRef, useState } from "react";
import { LogOut, Trash2, User, X } from "lucide-react";
import type { AccountDTO } from "@/lib/shared/contracts";
import { deleteAccountData, loginAccount, logoutAccount, registerAccount } from "@/lib/client/api";

interface AccountModalProps {
  account: AccountDTO | null;
  onClose: () => void;
  onAccountChange: (account: AccountDTO | null) => void;
  onDataDeleted: () => void;
}

export function AccountModal({ account, onClose, onAccountChange, onDataDeleted }: AccountModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const next =
        tab === "register"
          ? await registerAccount({ email, displayName, password })
          : await loginAccount({ email, password });
      onAccountChange(next);
      setPassword("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutAccount();
      onAccountChange(null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAll = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccountData();
      onAccountChange(null);
      onDataDeleted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete local data.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio account"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="fade-in w-full max-w-md border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-composer)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono-meta flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-[var(--accent)]">
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Workspace account
            </p>
            <h2 className="font-display mt-1 text-3xl leading-tight text-[var(--text-primary)]">
              {account ? account.displayName : "Sync across devices"}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {account ? (
          <div className="mt-5 space-y-5">
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-workspace)] p-3.5 text-sm">
              <p className="font-medium text-[var(--text-primary)]">{account.displayName}</p>
              <p className="font-mono-meta mt-0.5 text-xs text-[var(--text-muted)]">{account.email}</p>
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                Your conversations, recipes, and library plates sync across any browser signed into this account on this studio instance.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="mt-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Accounts are completely optional. Signing up links your existing anonymous conversations and recipes automatically.
            </p>
            <div role="tablist" className="mt-4 grid grid-cols-2 border border-[var(--border-subtle)]">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "register"}
                onClick={() => { setTab("register"); setError(null); }}
                className={`min-h-[38px] text-xs font-medium ${tab === "register" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"}`}
              >
                Create account
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "login"}
                onClick={() => { setTab("login"); setError(null); }}
                className={`min-h-[38px] text-xs font-medium ${tab === "login" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"}`}
              >
                Sign in
              </button>
            </div>

            <form onSubmit={(e) => void handleAuth(e)} className="mt-4 space-y-3">
              {tab === "register" && (
                <div>
                  <label htmlFor="acc-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Display name
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    required
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Maya Rao"
                    className="mt-1 min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)]"
                  />
                </div>
              )}
              <div>
                <label htmlFor="acc-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Email
                </label>
                <input
                  id="acc-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="mt-1 min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="acc-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Password
                </label>
                <input
                  id="acc-password"
                  type="password"
                  required
                  minLength={tab === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tab === "register" ? "At least 8 characters" : "Your password"}
                  className="mt-1 min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)]"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs text-[var(--danger)]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] w-full bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {busy ? "Please wait…" : tab === "register" ? "Create local account" : "Sign in"}
              </button>
            </form>
          </div>
        )}

        <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--danger)] hover:underline"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete my local studio data
            </button>
          ) : (
            <div className="space-y-2 border border-[var(--danger)]/40 bg-[var(--danger-bg)] p-3 text-xs">
              <p className="text-[var(--text-primary)]">
                Delete all conversations, recipes, uploads{account ? ", and this local account" : ""} from FRAME? Provider-side data at fal is not deleted.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteAll()}
                  className="bg-[var(--danger)] px-3 py-1.5 font-medium text-white"
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
