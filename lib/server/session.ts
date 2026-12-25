import "server-only";
import { limitRequests } from "./request";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "./db";
import { getServerEnv } from "./env";
import { AppError } from "./errors";

export const SESSION_COOKIE_NAME = "frame_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface SessionRecord {
  id: string;
  tokenHash: string;
  accessGranted: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

function hashToken(token: string): string {
  const secret = getServerEnv().sessionSecret ?? "frame-local-dev-salt";
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

// Rotating the evaluator code invalidates old grants without erasing history.
function accessFingerprint() {
  const code = getServerEnv().demoAccessCode;
  return code ? hashToken("access:" + code) : null;
}

function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function shouldUseSecureCookie(req?: NextRequest | Request): boolean {
  const env = getServerEnv();
  if (!env.isProduction) return false;
  if (!req) return true;
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  const host = (req.headers.get("host") ?? "").split(":")[0]?.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1") {
    return proto === "https";
  }
  return true;
}

export function setSessionCookie(res: NextResponse, token: string, req?: NextRequest | Request): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function createSessionRecord(accessGranted: boolean): { session: SessionRecord; rawToken: string } {
  const db = getDb();
  const id = crypto.randomUUID();
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, token_hash, access_granted, created_at, last_seen_at, expires_at, access_fingerprint)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, tokenHash, accessGranted ? 1 : 0, nowIso, nowIso, expiresAt, accessGranted ? accessFingerprint() : null);

  return {
    rawToken,
    session: {
      id,
      tokenHash,
      accessGranted,
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt,
    },
  };
}

export function markSessionAccessGranted(sessionId: string): void {
  const db = getDb();
  db.prepare("UPDATE sessions SET access_granted = 1, access_fingerprint = ?, last_seen_at = ? WHERE id = ?").run(
    accessFingerprint(),
    new Date().toISOString(),
    sessionId,
  );
}

function loadSessionByRawToken(rawToken: string | undefined): SessionRecord | null {
  if (!rawToken || rawToken.length < 16) return null;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT id, token_hash, access_granted, access_fingerprint, created_at, last_seen_at, expires_at
       FROM sessions WHERE token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        id: string;
        token_hash: string;
        access_granted: number;
        access_fingerprint: string | null;
        created_at: string;
        last_seen_at: string;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.id);
    return null;
  }

  db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(new Date().toISOString(), row.id);
  return {
    id: row.id,
    tokenHash: row.token_hash,
    accessGranted: row.access_granted === 1 && row.access_fingerprint === accessFingerprint(),
    createdAt: row.created_at,
    lastSeenAt: new Date().toISOString(),
    expiresAt: row.expires_at,
  };
}

export function getSessionFromRequest(req: NextRequest): SessionRecord | null {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return loadSessionByRawToken(rawToken);
}

export async function getSessionFromCookies(): Promise<SessionRecord | null> {
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  return loadSessionByRawToken(rawToken);
}

export function requireSession(req: NextRequest): SessionRecord {
  const session = getSessionFromRequest(req);
  if (!session) {
    throw new AppError({
      status: 401,
      code: "SESSION_REQUIRED",
      message: "Your session has expired. Refresh the page to continue.",
      retryable: true,
    });
  }
  limitRequests("api:" + session.id, 120);
  return session;
}

export function isAccessCodeValid(supplied: string | undefined): boolean {
  const required = getServerEnv().demoAccessCode;
  if (!required) return true;
  if (!supplied) return false;
  const a = Buffer.from(supplied.trim(), "utf8");
  const b = Buffer.from(required, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function requirePaidAccess(session: SessionRecord): void {
  const env = getServerEnv();
  if (env.isProduction && (!env.demoAccessCode || !env.sessionSecret || env.sessionSecret.length < 32)) {
    throw new AppError({ status: 503, code: "DEMO_NOT_SECURED", message: "Configure DEMO_ACCESS_CODE and a strong SESSION_SECRET before enabling generation." });
  }
  if (env.demoAccessCode && !session.accessGranted) {
    throw new AppError({
      status: 401,
      code: "ACCESS_CODE_REQUIRED",
      message: "Enter the evaluator access code to start generating media.",
      retryable: false,
    });
  }
  if (!env.falKey) {
    throw new AppError({
      status: 503,
      code: "PROVIDER_NOT_CONFIGURED",
      message: "Generation requires FAL_KEY to be configured on the server.",
      retryable: false,
    });
  }
}

/**
 * Same-origin check for state-changing API routes to defend against CSRF.
 */
export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get("origin");
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    throw new AppError({ status: 403, code: "CROSS_ORIGIN_FORBIDDEN", message: "Cross-origin request rejected." });
  }
  if (!origin) return; // Non-browser / same-origin fetch without Origin header
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new AppError({
      status: 403,
      code: "INVALID_ORIGIN",
      message: "Cross-origin request rejected.",
    });
  }
  const host = (req.headers.get("host") ?? new URL(req.url).host)
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (host && originHost !== host) {
    throw new AppError({
      status: 403,
      code: "CROSS_ORIGIN_FORBIDDEN",
      message: "Cross-origin request rejected.",
    });
  }
}
