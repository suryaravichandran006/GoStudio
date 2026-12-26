import "server-only";
import crypto from "node:crypto";
import type { AccountDTO } from "@/lib/shared/contracts";
import { getDb, runInTransaction } from "./db";
import { AppError } from "./errors";

const SCRYPT_KEY_LEN = 64;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LEN).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const expected = Buffer.from(parts[1], "hex");
  const actual = crypto.scryptSync(password, parts[0], SCRYPT_KEY_LEN);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  created_at: string;
}

function mapAccount(row: Pick<UserRow, "id" | "email" | "display_name" | "created_at">): AccountDTO {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

export function getAccountForSession(sessionId: string): AccountDTO | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(sessionId) as unknown as Pick<UserRow, "id" | "email" | "display_name" | "created_at"> | undefined;
  return row ? mapAccount(row) : null;
}

/**
 * Registers a local studio account and adopts the current anonymous session's
 * conversations and recipes so nothing created before signing up is lost.
 */
export function registerAccountForSession(
  sessionId: string,
  input: { email: string; displayName: string; password: string },
): AccountDTO {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
  if (existing) {
    throw new AppError({
      status: 409,
      code: "ACCOUNT_EXISTS",
      message: "An account with this email already exists. Sign in instead.",
    });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(input.password);

  runInTransaction(db, () => {
    db.prepare(
      "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(id, email, input.displayName.trim(), passwordHash, now);

    db.prepare("UPDATE sessions SET user_id = ? WHERE id = ?").run(id, sessionId);
    db.prepare("UPDATE conversations SET user_id = ? WHERE owner_session_id = ? AND user_id IS NULL").run(id, sessionId);
    db.prepare("UPDATE recipes SET user_id = ? WHERE owner_session_id = ? AND user_id IS NULL").run(id, sessionId);
  });

  return { id, email, displayName: input.displayName.trim(), createdAt: now };
}

/**
 * Signs an existing account into the current browser session, syncing any
 * anonymous conversations/recipes created before sign-in.
 */
export function loginAccountForSession(
  sessionId: string,
  input: { email: string; password: string },
): AccountDTO {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const row = db
    .prepare("SELECT id, email, display_name, password_hash, created_at FROM users WHERE email = ?")
    .get(email) as unknown as UserRow | undefined;

  if (!row || !verifyPassword(input.password, row.password_hash)) {
    throw new AppError({
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Incorrect email or password.",
    });
  }

  runInTransaction(db, () => {
    db.prepare("UPDATE sessions SET user_id = ? WHERE id = ?").run(row.id, sessionId);
    db.prepare("UPDATE conversations SET user_id = ? WHERE owner_session_id = ? AND user_id IS NULL").run(row.id, sessionId);
    db.prepare("UPDATE recipes SET user_id = ? WHERE owner_session_id = ? AND user_id IS NULL").run(row.id, sessionId);
  });

  return mapAccount(row);
}

export function logoutAccountFromSession(sessionId: string): void {
  const db = getDb();
  db.prepare("UPDATE sessions SET user_id = NULL WHERE id = ?").run(sessionId);
}

/**
 * Permanently deletes all local FRAME data owned by this session (and linked user account
 * if requested). Clearly documented as local deletion only — provider-side data is separate.
 */
export function deleteAccountDataForSession(sessionId: string): { deletedConversations: number; deletedRecipes: number } {
  const db = getDb();
  return runInTransaction(db, () => {
    const sess = db.prepare("SELECT user_id FROM sessions WHERE id = ?").get(sessionId) as
      | { user_id: string | null }
      | undefined;
    const userId = sess?.user_id ?? null;

    const convRes = userId
      ? db.prepare("DELETE FROM conversations WHERE owner_session_id = ? OR user_id = ?").run(sessionId, userId)
      : db.prepare("DELETE FROM conversations WHERE owner_session_id = ?").run(sessionId);

    const recRes = userId
      ? db.prepare("DELETE FROM recipes WHERE owner_session_id = ? OR user_id = ?").run(sessionId, userId)
      : db.prepare("DELETE FROM recipes WHERE owner_session_id = ?").run(sessionId);

    db.prepare("DELETE FROM uploads WHERE owner_session_id = ?").run(sessionId);

    if (userId) {
      db.prepare("UPDATE sessions SET user_id = NULL WHERE user_id = ?").run(userId);
      db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    }

    return {
      deletedConversations: Number(convRes.changes),
      deletedRecipes: Number(recRes.changes),
    };
  });
}
