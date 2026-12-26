import "server-only";
import crypto from "node:crypto";
import type {
  ArtifactFileDTO,
  ArtifactKind,
  SharedConversationDTO,
  ShareCommentDTO,
  ShareLinkDTO,
} from "@/lib/shared/contracts";
import { getDb } from "./db";
import { AppError } from "./errors";
import { getOwnedConversationRow } from "./repositories";

interface ShareRow {
  token: string;
  conversation_id: string;
  owner_session_id: string;
  created_at: string;
  revoked_at: string | null;
}

function getCommentCount(token: string): number {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) AS cnt FROM share_comments WHERE share_token = ?").get(token) as { cnt: number };
  return Number(row.cnt ?? 0);
}

export function getShareLinkForConversation(ownerSessionId: string, conversationId: string): ShareLinkDTO | null {
  getOwnedConversationRow(ownerSessionId, conversationId);
  const db = getDb();
  const row = db
    .prepare(
      "SELECT token, conversation_id, owner_session_id, created_at, revoked_at FROM conversation_shares WHERE conversation_id = ? AND revoked_at IS NULL",
    )
    .get(conversationId) as unknown as ShareRow | undefined;
  if (!row) return null;
  return {
    token: row.token,
    url: `/share/${row.token}`,
    createdAt: row.created_at,
    commentCount: getCommentCount(row.token),
  };
}

export function createOrReuseShareLink(ownerSessionId: string, conversationId: string): ShareLinkDTO {
  getOwnedConversationRow(ownerSessionId, conversationId);
  const db = getDb();
  const existing = db
    .prepare(
      "SELECT token, conversation_id, owner_session_id, created_at, revoked_at FROM conversation_shares WHERE conversation_id = ?",
    )
    .get(conversationId) as unknown as ShareRow | undefined;

  if (existing && !existing.revoked_at) {
    return {
      token: existing.token,
      url: `/share/${existing.token}`,
      createdAt: existing.created_at,
      commentCount: getCommentCount(existing.token),
    };
  }

  const token = crypto.randomBytes(18).toString("base64url");
  const now = new Date().toISOString();
  if (existing) {
    db.prepare(
      "UPDATE conversation_shares SET token = ?, owner_session_id = ?, created_at = ?, revoked_at = NULL WHERE conversation_id = ?",
    ).run(token, ownerSessionId, now, conversationId);
    db.prepare("DELETE FROM share_comments WHERE share_token = ?").run(existing.token);
  } else {
    db.prepare(
      "INSERT INTO conversation_shares (token, conversation_id, owner_session_id, created_at, revoked_at) VALUES (?, ?, ?, ?, NULL)",
    ).run(token, conversationId, ownerSessionId, now);
  }

  return { token, url: `/share/${token}`, createdAt: now, commentCount: 0 };
}

export function revokeShareLink(ownerSessionId: string, conversationId: string): void {
  getOwnedConversationRow(ownerSessionId, conversationId);
  const db = getDb();
  db.prepare(
    "UPDATE conversation_shares SET revoked_at = ? WHERE conversation_id = ? AND owner_session_id = ?",
  ).run(new Date().toISOString(), conversationId, ownerSessionId);
}

export function getPublicSharedConversation(token: string): SharedConversationDTO {
  const db = getDb();
  const share = db
    .prepare("SELECT token, conversation_id, revoked_at FROM conversation_shares WHERE token = ?")
    .get(token) as { token: string; conversation_id: string; revoked_at: string | null } | undefined;

  if (!share || share.revoked_at) {
    throw new AppError({
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "This review link is unavailable or has been revoked.",
    });
  }

  const conv = db
    .prepare("SELECT title, created_at, updated_at FROM conversations WHERE local_id = ? AND archived_at IS NULL")
    .get(share.conversation_id) as { title: string; created_at: string; updated_at: string } | undefined;

  if (!conv) {
    throw new AppError({ status: 404, code: "SHARE_NOT_FOUND", message: "This review link is no longer available." });
  }

  const msgRows = db
    .prepare(
      "SELECT local_id, role, text, local_response_id, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC",
    )
    .all(share.conversation_id) as Array<{
    local_id: string;
    role: "user" | "assistant";
    text: string;
    local_response_id: string | null;
    created_at: string;
  }>;

  const respFinalRows = db
    .prepare("SELECT local_id, final_artifact_ids_json FROM responses WHERE conversation_id = ?")
    .all(share.conversation_id) as Array<{ local_id: string; final_artifact_ids_json: string }>;
  const finalSet = new Set<string>();
  for (const rf of respFinalRows) {
    try {
      const ids = JSON.parse(rf.final_artifact_ids_json) as string[];
      if (Array.isArray(ids)) ids.forEach((id) => finalSet.add(id));
    } catch {
      // ignore
    }
  }

  const artRows = db
    .prepare(
      "SELECT local_id, local_response_id, kind, title, files_json, created_at FROM artifacts WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC",
    )
    .all(share.conversation_id) as Array<{
    local_id: string;
    local_response_id: string;
    kind: ArtifactKind;
    title: string | null;
    files_json: string;
    created_at: string;
  }>;

  const commentRows = db
    .prepare(
      "SELECT id, author_name, body, created_at FROM share_comments WHERE share_token = ? ORDER BY created_at ASC, rowid ASC",
    )
    .all(token) as Array<{ id: string; author_name: string; body: string; created_at: string }>;

  return {
    title: conv.title,
    createdAt: conv.created_at,
    updatedAt: conv.updated_at,
    messages: msgRows.map((m) => ({
      id: m.local_id,
      role: m.role,
      text: m.text,
      localResponseId: m.local_response_id,
      createdAt: m.created_at,
    })),
    artifacts: artRows.map((a) => {
      let files: ArtifactFileDTO[] = [];
      try {
        files = JSON.parse(a.files_json) as ArtifactFileDTO[];
      } catch {
        files = [];
      }
      return {
        id: a.local_id,
        localResponseId: a.local_response_id,
        kind: a.kind,
        title: a.title ?? undefined,
        isFinal: finalSet.has(a.local_id),
        primaryFile: files[0] ?? null,
        createdAt: a.created_at,
      };
    }),
    comments: commentRows.map((c) => ({
      id: c.id,
      authorName: c.author_name,
      body: c.body,
      createdAt: c.created_at,
    })),
  };
}

export function addShareComment(token: string, input: { authorName: string; body: string }): ShareCommentDTO {
  const db = getDb();
  const share = db
    .prepare("SELECT token, revoked_at FROM conversation_shares WHERE token = ?")
    .get(token) as { token: string; revoked_at: string | null } | undefined;

  if (!share || share.revoked_at) {
    throw new AppError({
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "This review link is unavailable or has been revoked.",
    });
  }

  const count = getCommentCount(token);
  if (count >= 100) {
    throw new AppError({
      status: 429,
      code: "COMMENT_LIMIT_REACHED",
      message: "This review thread has reached its comment limit.",
    });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO share_comments (id, share_token, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run(id, token, input.authorName.trim(), input.body.trim(), now);

  return { id, authorName: input.authorName.trim(), body: input.body.trim(), createdAt: now };
}
