"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare, Send, Box, Volume2 } from "lucide-react";
import type { SharedConversationDTO } from "@/lib/shared/contracts";
import { getSharedConversation, postShareComment } from "@/lib/client/api";
import { BrandMark } from "@/components/primitives/BrandMark";

export function SharedReviewView({ token }: { token: string }) {
  const [shared, setShared] = useState<SharedConversationDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState("");
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getSharedConversation(token)
      .then((res) => {
        if (!cancelled) setShared(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "This review link is unavailable.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorName.trim() || !body.trim()) return;
    setPosting(true);
    setCommentError(null);
    try {
      const comment = await postShareComment(token, { authorName: authorName.trim(), body: body.trim() });
      setShared((prev) => (prev ? { ...prev, comments: [...prev.comments, comment] } : prev));
      setBody("");
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : "Could not post comment.");
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-workspace)] text-[var(--text-primary)]">
      <header className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-workspace)] px-4 sm:px-8">
        <Link href="/" aria-label="FRAME Studio">
          <BrandMark />
        </Link>
        <span className="font-mono-meta text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
          Read-only review
        </span>
      </header>

      <main className="mx-auto max-w-[920px] px-4 py-10 sm:px-8">
        {loading ? (
          <p className="py-20 text-center text-sm text-[var(--text-muted)]">Loading review snapshot…</p>
        ) : error || !shared ? (
          <div className="mx-auto max-w-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
            <h1 className="font-display text-3xl text-[var(--text-primary)]">Link unavailable</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              {error || "This review link may have been revoked or removed."}
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex min-h-[42px] items-center bg-[var(--text-primary)] px-5 text-sm font-medium text-[var(--bg-surface)] hover:bg-[var(--accent)]"
            >
              Open FRAME
            </Link>
          </div>
        ) : (
          <div className="space-y-10">
            <div className="border-b border-[var(--border-subtle)] pb-6">
              <p className="font-mono-meta text-[10px] uppercase tracking-[0.12em] text-[var(--accent)]">
                Shared creative thread
              </p>
              <h1 className="font-display mt-2 text-4xl leading-tight text-[var(--text-primary)]">
                {shared.title}
              </h1>
            </div>

            <div className="space-y-8">
              {shared.messages.map((m) => (
                <div key={m.id} className={m.role === "user" ? "flex flex-col items-end gap-1.5" : "space-y-2"}>
                  <span className="font-mono-meta text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    {m.role === "user" ? "Brief" : "Frame"}
                  </span>
                  <div
                    className={
                      m.role === "user"
                        ? "max-w-[85%] border-r-2 border-[var(--text-primary)] bg-[var(--bg-subtle)]/75 px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap"
                        : "max-w-[68ch] text-[15px] leading-[1.68] whitespace-pre-wrap"
                    }
                  >
                    {m.text}
                  </div>
                </div>
              ))}
            </div>

            {shared.artifacts.length > 0 && (
              <section aria-label="Generated plates" className="space-y-4">
                <h2 className="font-mono-meta text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Plates ({shared.artifacts.length})
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {shared.artifacts.map((art) => (
                    <figure key={art.id} className="overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                      <div className="flex min-h-[220px] items-center justify-center bg-[var(--bg-media-mat)]">
                        {art.kind === "video" && art.primaryFile?.url ? (
                          <video src={art.primaryFile.url} controls playsInline className="max-h-[400px] w-full object-contain" />
                        ) : art.kind === "audio" && art.primaryFile?.url ? (
                          <div className="flex w-full flex-col items-center gap-3 p-6">
                            <Volume2 className="h-6 w-6 text-[var(--accent)]" aria-hidden="true" />
                            <audio src={art.primaryFile.url} controls className="w-full" />
                          </div>
                        ) : art.kind === "3d" ? (
                          <div className="flex flex-col items-center gap-2 p-8 text-[var(--text-on-dark)]">
                            <Box className="h-7 w-7 text-[var(--accent)]" aria-hidden="true" />
                            <span className="text-xs">3D asset</span>
                          </div>
                        ) : art.primaryFile?.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={art.primaryFile.url} alt={art.title || "Shared plate"} className="max-h-[420px] w-full object-contain" />
                        ) : (
                          <span className="text-xs text-[#bdb7ac]">Preview unavailable</span>
                        )}
                      </div>
                      <figcaption className="flex items-center justify-between border-t border-[var(--border-subtle)] px-3 py-2 text-xs">
                        <span className="truncate font-medium">{art.title || art.kind}</span>
                        {art.isFinal && (
                          <span className="font-mono-meta bg-[var(--accent)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--accent-fg)]">
                            Final
                          </span>
                        )}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            )}

            <section aria-label="Reviewer comments" className="border-t border-[var(--border-subtle)] pt-8">
              <h2 className="font-display flex items-center gap-2 text-2xl text-[var(--text-primary)]">
                <MessageSquare className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
                Review notes
              </h2>

              {shared.comments.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--text-muted)]">No review notes yet. Leave feedback below.</p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                  {shared.comments.map((c) => (
                    <li key={c.id} className="py-3.5">
                      <p className="text-xs font-medium text-[var(--text-primary)]">{c.authorName}</p>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">{c.body}</p>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={(e) => void handleComment(e)} className="mt-5 space-y-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Your name"
                  aria-label="Your name"
                  className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--bg-workspace)] px-3 text-sm text-[var(--text-primary)]"
                />
                <textarea
                  rows={2}
                  required
                  maxLength={1000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Leave art-direction feedback or approval notes…"
                  aria-label="Review comment"
                  className="w-full resize-y border border-[var(--border-strong)] bg-[var(--bg-workspace)] p-3 text-sm text-[var(--text-primary)]"
                />
                {commentError && <p role="alert" className="text-xs text-[var(--danger)]">{commentError}</p>}
                <button
                  type="submit"
                  disabled={posting}
                  className="inline-flex min-h-[40px] items-center gap-1.5 bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--bg-surface)] hover:bg-[var(--accent)] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {posting ? "Posting…" : "Post note"}
                </button>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
