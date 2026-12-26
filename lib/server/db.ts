import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getServerEnv } from "./env";

const MIGRATIONS: Array<{ version: number; sql: string }> = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        access_granted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        local_id TEXT PRIMARY KEY,
        owner_session_id TEXT NOT NULL,
        provider_conversation_id TEXT,
        title TEXT NOT NULL,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_conversations_owner
        ON conversations(owner_session_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS responses (
        local_id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        provider_response_id TEXT,
        provider_conversation_id TEXT,
        status TEXT NOT NULL,
        phase TEXT NOT NULL,
        sequence INTEGER NOT NULL DEFAULT -1,
        output_text TEXT NOT NULL DEFAULT '',
        operations_json TEXT NOT NULL DEFAULT '[]',
        pending_inputs_json TEXT NOT NULL DEFAULT '[]',
        error_json TEXT,
        partial_errors_json TEXT NOT NULL DEFAULT '[]',
        observation_state TEXT NOT NULL DEFAULT 'idle',
        has_pending_submission INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY (conversation_id) REFERENCES conversations(local_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_responses_conversation
        ON responses(conversation_id, started_at ASC);

      CREATE TABLE IF NOT EXISTS messages (
        local_id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        text TEXT NOT NULL,
        local_response_id TEXT,
        attachments_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(local_id) ON DELETE CASCADE,
        FOREIGN KEY (local_response_id) REFERENCES responses(local_id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conversation
        ON messages(conversation_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS commands (
        command_id TEXT NOT NULL,
        owner_session_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        local_response_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('create_response', 'answer_input', 'cancel_response')),
        request_json TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        state TEXT NOT NULL CHECK(state IN ('journaled', 'submitted', 'accepted', 'failed_definitive', 'uncertain')),
        provider_response_id TEXT,
        last_error_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (owner_session_id, command_id),
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (conversation_id) REFERENCES conversations(local_id) ON DELETE CASCADE,
        FOREIGN KEY (local_response_id) REFERENCES responses(local_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_commands_response
        ON commands(local_response_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS artifacts (
        local_id TEXT PRIMARY KEY,
        local_response_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        owner_session_id TEXT NOT NULL,
        provider_artifact_id TEXT NOT NULL,
        revision INTEGER,
        kind TEXT NOT NULL CHECK(kind IN ('image', 'video', 'other')),
        title TEXT,
        files_json TEXT NOT NULL DEFAULT '[]',
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(local_response_id, provider_artifact_id),
        FOREIGN KEY (local_response_id) REFERENCES responses(local_id) ON DELETE CASCADE,
        FOREIGN KEY (conversation_id) REFERENCES conversations(local_id) ON DELETE CASCADE,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_artifacts_conversation
        ON artifacts(conversation_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS uploads (
        local_id TEXT PRIMARY KEY,
        owner_session_id TEXT NOT NULL,
        provider_url TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        filename TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_uploads_owner
        ON uploads(owner_session_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS quota_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scope TEXT NOT NULL CHECK(scope IN ('session', 'global')),
        scope_key TEXT NOT NULL,
        date_bucket TEXT NOT NULL,
        command_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('reserved', 'committed', 'released')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(scope, scope_key, command_id)
      );

      CREATE INDEX IF NOT EXISTS idx_quota_bucket
        ON quota_ledger(scope, scope_key, date_bucket, state);
    `,
  },
  {
    version: 2,
    sql: `CREATE TABLE request_limits (scope TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at INTEGER NOT NULL);`,
  },
  {
    version: 3,
    sql: "ALTER TABLE sessions ADD COLUMN access_fingerprint TEXT;",
  },
  {
    version: 4,
    // A command UUID is unique only within one browser session.
    sql: `UPDATE quota_ledger SET command_id = COALESCE(
      (SELECT local_response_id FROM commands WHERE commands.command_id = quota_ledger.command_id
        AND kind = 'create_response' LIMIT 1), command_id);
      ALTER TABLE quota_ledger RENAME COLUMN command_id TO local_response_id;`,
  },
  {
    version: 5,
    sql: `
      CREATE TABLE IF NOT EXISTS recipes (
        local_id TEXT PRIMARY KEY,
        owner_session_id TEXT NOT NULL,
        name TEXT NOT NULL,
        prompt TEXT NOT NULL,
        intent TEXT NOT NULL DEFAULT 'auto' CHECK(intent IN ('auto', 'image', 'video')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_recipes_owner
        ON recipes(owner_session_id, updated_at DESC);
    `,
  },
  {
    version: 6,
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      ALTER TABLE sessions ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE conversations ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE responses ADD COLUMN plans_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE responses ADD COLUMN final_artifact_ids_json TEXT NOT NULL DEFAULT '[]';

      CREATE INDEX IF NOT EXISTS idx_conversations_user
        ON conversations(user_id, updated_at DESC);

      -- Rebuild recipes table to support expanded creative intents (auto, image, video, audio, 3d) and user_id
      CREATE TABLE recipes_v6 (
        local_id TEXT PRIMARY KEY,
        owner_session_id TEXT NOT NULL,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        prompt TEXT NOT NULL,
        intent TEXT NOT NULL DEFAULT 'auto' CHECK(intent IN ('auto', 'image', 'video', 'audio', '3d')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );
      INSERT INTO recipes_v6 (local_id, owner_session_id, user_id, name, prompt, intent, created_at, updated_at)
        SELECT local_id, owner_session_id, NULL, name, prompt, intent, created_at, updated_at FROM recipes;
      DROP TABLE recipes;
      ALTER TABLE recipes_v6 RENAME TO recipes;
      CREATE INDEX IF NOT EXISTS idx_recipes_owner ON recipes(owner_session_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_recipes_user ON recipes(user_id, updated_at DESC);

      -- Rebuild artifacts table to allow audio and 3d artifact kinds alongside image/video/other
      CREATE TABLE artifacts_v6 (
        local_id TEXT PRIMARY KEY,
        local_response_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        owner_session_id TEXT NOT NULL,
        provider_artifact_id TEXT NOT NULL,
        revision INTEGER,
        kind TEXT NOT NULL CHECK(kind IN ('image', 'video', 'audio', '3d', 'other')),
        title TEXT,
        files_json TEXT NOT NULL DEFAULT '[]',
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(local_response_id, provider_artifact_id),
        FOREIGN KEY (local_response_id) REFERENCES responses(local_id) ON DELETE CASCADE,
        FOREIGN KEY (conversation_id) REFERENCES conversations(local_id) ON DELETE CASCADE,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );
      INSERT INTO artifacts_v6 SELECT * FROM artifacts;
      DROP TABLE artifacts;
      ALTER TABLE artifacts_v6 RENAME TO artifacts;
      CREATE INDEX IF NOT EXISTS idx_artifacts_conversation ON artifacts(conversation_id, created_at ASC);

      -- Revocable read-only share links & reviewer comments (team review lite)
      CREATE TABLE IF NOT EXISTS conversation_shares (
        token TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL UNIQUE,
        owner_session_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        revoked_at TEXT,
        FOREIGN KEY (conversation_id) REFERENCES conversations(local_id) ON DELETE CASCADE,
        FOREIGN KEY (owner_session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS share_comments (
        id TEXT PRIMARY KEY,
        share_token TEXT NOT NULL,
        author_name TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (share_token) REFERENCES conversation_shares(token) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_share_comments_token
        ON share_comments(share_token, created_at ASC);
    `,
  },
];

let cachedDb: DatabaseSync | null = null;
let cachedPath: string | null = null;

export function applyMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => Number(r.version)));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

export function openDatabase(dbPath: string): DatabaseSync {
  const isMemory = dbPath === ":memory:";
  if (!isMemory) {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const db = new DatabaseSync(resolved);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    applyMigrations(db);
    return db;
  }

  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  applyMigrations(db);
  return db;
}

export function getDb(): DatabaseSync {
  const dbPath = getServerEnv().databasePath;
  if (cachedDb && cachedPath === dbPath) {
    return cachedDb;
  }
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore close errors during switch
    }
    cachedDb = null;
  }
  cachedDb = openDatabase(dbPath);
  cachedPath = dbPath;
  return cachedDb;
}

/**
 * Helper to execute a synchronous SQLite write transaction cleanly.
 * Never hold a transaction open across network I/O.
 */
export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function resetDbCacheForTests(): void {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore
    }
  }
  cachedDb = null;
  cachedPath = null;
}

export function setDbForTests(db: DatabaseSync | null, dbPath = ":memory:"): void {
  cachedDb = db;
  cachedPath = db ? dbPath : null;
}
