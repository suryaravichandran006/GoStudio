import "server-only";
import { getDb } from "./db";
import { getServerEnv } from "./env";
import { AppError } from "./errors";

export function utcDateBucket(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export interface QuotaUsageSnapshot {
  sessionDailyStartLimit: number;
  sessionStartsUsed: number;
  globalDailyStartLimit: number;
  globalStartsUsed: number;
  maxActiveGenerations: number;
  activeGlobalCount: number;
  activeSessionCount: number;
}

export function getQuotaUsage(sessionId: string): QuotaUsageSnapshot {
  const db = getDb();
  const env = getServerEnv();
  const bucket = utcDateBucket();

  const sessionStarts = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM quota_ledger
       WHERE scope = 'session' AND scope_key = ? AND date_bucket = ? AND state IN ('reserved', 'committed')`,
    )
    .get(sessionId, bucket) as { cnt: number };

  const globalStarts = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM quota_ledger
       WHERE scope = 'global' AND scope_key = 'all' AND date_bucket = ? AND state IN ('reserved', 'committed')`,
    )
    .get(bucket) as { cnt: number };

  const activeGlobal = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM responses
       WHERE status IN ('starting', 'queued', 'in_progress', 'waiting_for_input', 'cancelling')`,
    )
    .get() as { cnt: number };

  const activeSession = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM responses r
       JOIN conversations c ON c.local_id = r.conversation_id
       WHERE c.owner_session_id = ?
         AND r.status IN ('starting', 'queued', 'in_progress', 'waiting_for_input', 'cancelling')`,
    )
    .get(sessionId) as { cnt: number };

  return {
    sessionDailyStartLimit: env.sessionDailyStartLimit,
    sessionStartsUsed: Number(sessionStarts.cnt),
    globalDailyStartLimit: env.globalDailyStartLimit,
    globalStartsUsed: Number(globalStarts.cnt),
    maxActiveGenerations: env.maxActiveGenerations,
    activeGlobalCount: Number(activeGlobal.cnt),
    activeSessionCount: Number(activeSession.cnt),
  };
}

/**
 * Must be called inside an open BEGIN IMMEDIATE transaction.
 * Reserves both session and global daily start quota for a new command.
 */
export function reserveStartQuota(sessionId: string, localResponseId: string, nowIso: string): void {
  const db = getDb();
  const usage = getQuotaUsage(sessionId);
  const bucket = utcDateBucket(new Date(nowIso));

  if (usage.activeSessionCount >= 1) {
    throw new AppError({
      status: 409,
      code: "SESSION_ACTIVE_GENERATION",
      message: "You already have a generation in progress. Wait for it to finish or stop it before starting another.",
      retryable: false,
      recoverable: true,
    });
  }

  if (usage.activeGlobalCount >= usage.maxActiveGenerations) {
    throw new AppError({
      status: 429,
      code: "GLOBAL_CONCURRENCY_LIMIT",
      message: "The studio is currently at capacity. Please try again in a moment.",
      retryable: true,
    });
  }

  if (usage.sessionStartsUsed >= usage.sessionDailyStartLimit) {
    throw new AppError({
      status: 429,
      code: "SESSION_QUOTA_EXCEEDED",
      message: `Daily demo limit reached (${usage.sessionDailyStartLimit} generations per session). You can still reopen and inspect existing threads.`,
      retryable: false,
    });
  }

  if (usage.globalStartsUsed >= usage.globalDailyStartLimit) {
    throw new AppError({
      status: 429,
      code: "GLOBAL_QUOTA_EXCEEDED",
      message: "The daily shared demo quota has been reached. Please try again tomorrow.",
      retryable: false,
    });
  }

  const stmt = db.prepare(
    `INSERT INTO quota_ledger (scope, scope_key, date_bucket, local_response_id, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'reserved', ?, ?)`,
  );
  stmt.run("session", sessionId, bucket, localResponseId, nowIso, nowIso);
  stmt.run("global", "all", bucket, localResponseId, nowIso, nowIso);
}

export function commitStartQuota(localResponseId: string): void {
  const db = getDb();
  db.prepare("UPDATE quota_ledger SET state = 'committed', updated_at = ? WHERE local_response_id = ?").run(
    new Date().toISOString(),
    localResponseId,
  );
}

/**
 * Release only on definitive pre-execution rejection (never on timeout/uncertain ack).
 */
export function releaseStartQuota(localResponseId: string): void {
  const db = getDb();
  db.prepare(
    "UPDATE quota_ledger SET state = 'released', updated_at = ? WHERE local_response_id = ? AND state = 'reserved'",
  ).run(new Date().toISOString(), localResponseId);
}
