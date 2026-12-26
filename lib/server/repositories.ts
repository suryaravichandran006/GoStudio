import "server-only";
import { pickPrimaryFile, thumbnail } from "@/lib/shared/media";
import crypto from "node:crypto";
import type {
  ArtifactDTO,
  ArtifactFileDTO,
  ConversationDetailDTO,
  ConversationSummaryDTO,
  CreativeIntent,
  LibraryArtifactDTO,
  MessageAttachmentDTO,
  MessageDTO,
  NormalizedErrorDTO,
  ObservationState,
  OperationSummaryDTO,
  PendingInputDTO,
  PlanBlockDTO,
  RecipeDTO,
  ResponsePhase,
  ResponseSnapshotDTO,
  ResponseStatus,
  UploadedReferenceDTO,
} from "@/lib/shared/contracts";
import { isActiveStatus } from "@/lib/shared/presentation";
import { getDb, runInTransaction } from "./db";
import { AppError } from "./errors";

export interface ConversationRow {
  local_id: string;
  owner_session_id: string;
  provider_conversation_id: string | null;
  title: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResponseRow {
  local_id: string;
  conversation_id: string;
  provider_response_id: string | null;
  provider_conversation_id: string | null;
  status: string;
  phase: string;
  sequence: number;
  output_text: string;
  operations_json: string;
  pending_inputs_json: string;
  error_json: string | null;
  partial_errors_json: string;
  observation_state: string;
  has_pending_submission: number;
  plans_json?: string;
  final_artifact_ids_json?: string;
  started_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface CommandRow {
  command_id: string;
  owner_session_id: string;
  conversation_id: string;
  local_response_id: string;
  kind: "create_response" | "answer_input" | "cancel_response";
  request_json: string;
  request_hash: string;
  idempotency_key: string;
  state: "journaled" | "submitted" | "accepted" | "failed_definitive" | "uncertain";
  provider_response_id: string | null;
  last_error_json: string | null;
  created_at: string;
  updated_at: string;
}

export interface ArtifactRow {
  local_id: string;
  local_response_id: string;
  conversation_id: string;
  owner_session_id: string;
  provider_artifact_id: string;
  revision: number | null;
  kind: "image" | "video" | "audio" | "3d" | "other";
  title: string | null;
  files_json: string;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface UploadRow {
  local_id: string;
  owner_session_id: string;
  provider_url: string;
  mime_type: string;
  size_bytes: number;
  filename: string;
  created_at: string;
  expires_at: string | null;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapArtifactRow(row: ArtifactRow): ArtifactDTO {
  const files = safeJsonParse<ArtifactFileDTO[]>(row.files_json, []);
  const primaryFile = pickPrimaryFile(files, row.kind);
  return {
    localId: row.local_id,
    localResponseId: row.local_response_id,
    providerArtifactId: row.provider_artifact_id,
    revision: row.revision ?? undefined,
    kind: row.kind,
    title: row.title ?? undefined,
    primaryFile,
    files,
    error: row.error ?? undefined,
    createdAt: row.created_at,
  };
}

export function mapResponseRow(row: ResponseRow, artifacts: ArtifactDTO[]): ResponseSnapshotDTO {
  const status = row.status as ResponseStatus;
  const observationState = row.observation_state as ObservationState;
  const hasPendingSubmission = row.has_pending_submission === 1;
  const active = isActiveStatus(status);
  const finalArtifactIds = safeJsonParse<string[]>(row.final_artifact_ids_json, []);
  const finalSet = new Set(finalArtifactIds);
  const decoratedArtifacts = finalSet.size > 0
    ? artifacts.map((a) => (finalSet.has(a.localId) ? { ...a, isFinal: true } : a))
    : artifacts;
  return {
    localId: row.local_id,
    conversationId: row.conversation_id,
    providerResponseId: row.provider_response_id,
    providerConversationId: row.provider_conversation_id,
    status,
    phase: row.phase as ResponsePhase,
    sequence: Number(row.sequence),
    outputText: row.output_text,
    operations: safeJsonParse<OperationSummaryDTO[]>(row.operations_json, []),
    pendingInputs: safeJsonParse<PendingInputDTO[]>(row.pending_inputs_json, []),
    artifacts: decoratedArtifacts,
    plans: safeJsonParse<PlanBlockDTO[]>(row.plans_json, []),
    finalArtifactIds,
    error: safeJsonParse<NormalizedErrorDTO | null>(row.error_json, null),
    partialErrors: safeJsonParse<string[]>(row.partial_errors_json, []),
    observationState,
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    canCancel: active && status !== "cancelling" && Boolean(row.provider_response_id),
    canRecover: hasPendingSubmission || observationState === "interrupted" || (status === "starting" && !row.provider_response_id),
    hasPendingSubmission,
  };
}

function getSessionUserId(sessionId: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT user_id FROM sessions WHERE id = ?").get(sessionId) as
    | { user_id: string | null }
    | undefined;
  return row?.user_id ?? null;
}

export function createConversation(ownerSessionId: string, title = "New conversation"): ConversationRow {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const userId = getSessionUserId(ownerSessionId);
  db.prepare(
    `INSERT INTO conversations (local_id, owner_session_id, user_id, provider_conversation_id, title, archived_at, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, NULL, ?, ?)`,
  ).run(id, ownerSessionId, userId, title, now, now);

  return {
    local_id: id,
    owner_session_id: ownerSessionId,
    provider_conversation_id: null,
    title,
    archived_at: null,
    created_at: now,
    updated_at: now,
  };
}

export function getOwnedConversationRow(ownerSessionId: string, conversationId: string): ConversationRow {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const row = (userId
    ? db
        .prepare(
          `SELECT local_id, owner_session_id, provider_conversation_id, title, archived_at, created_at, updated_at
           FROM conversations
           WHERE local_id = ? AND (owner_session_id = ? OR user_id = ?) AND archived_at IS NULL`,
        )
        .get(conversationId, ownerSessionId, userId)
    : db
        .prepare(
          `SELECT local_id, owner_session_id, provider_conversation_id, title, archived_at, created_at, updated_at
           FROM conversations
           WHERE local_id = ? AND owner_session_id = ? AND archived_at IS NULL`,
        )
        .get(conversationId, ownerSessionId)) as ConversationRow | undefined;

  if (!row) {
    throw new AppError({
      status: 404,
      code: "CONVERSATION_NOT_FOUND",
      message: "Conversation not found.",
    });
  }
  return row;
}

export function listOwnedConversations(ownerSessionId: string, limit = 50): ConversationSummaryDTO[] {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const query = `SELECT c.local_id, c.title, c.created_at, c.updated_at,
              (SELECT r.status FROM responses r
               WHERE r.conversation_id = c.local_id
                 AND r.status IN ('starting','queued','in_progress','waiting_for_input','cancelling')
               ORDER BY r.started_at DESC LIMIT 1) AS active_status,
              (SELECT COUNT(*) FROM artifacts a
               WHERE a.conversation_id = c.local_id) AS artifact_count,
              (SELECT a.files_json FROM artifacts a
               WHERE a.conversation_id = c.local_id AND a.kind IN ('image','video') AND EXISTS (SELECT 1 FROM json_each(a.files_json) WHERE json_extract(value, '$.mimeType') LIKE 'image/%')
               ORDER BY a.created_at DESC, a.rowid DESC LIMIT 1) AS latest_image_files
       FROM conversations c
       WHERE ${userId ? "(c.owner_session_id = ? OR c.user_id = ?)" : "c.owner_session_id = ?"} AND c.archived_at IS NULL
       ORDER BY c.updated_at DESC
       LIMIT ?`;
  const rows = (userId
    ? db.prepare(query).all(ownerSessionId, userId, Math.min(Math.max(limit, 1), 100))
    : db.prepare(query).all(ownerSessionId, Math.min(Math.max(limit, 1), 100))) as Array<{
    local_id: string;
    title: string;
    created_at: string;
    updated_at: string;
    active_status: string | null;
    artifact_count: number;
    latest_image_files: string | null;
  }>;

  return rows.map((r) => {
    const files = safeJsonParse<ArtifactFileDTO[]>(r.latest_image_files, []);
    return {
      localId: r.local_id,
      title: r.title,
      hasActiveResponse: Boolean(r.active_status),
      activeStatus: (r.active_status as ResponseStatus | null) ?? null,
      thumbnailUrl: thumbnail(files) ?? null,
      artifactCount: Number(r.artifact_count ?? 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });
}

export function getOwnedConversationDetail(ownerSessionId: string, conversationId: string): ConversationDetailDTO {
  const db = getDb();
  const conv = getOwnedConversationRow(ownerSessionId, conversationId);

  const msgRows = db
    .prepare(
      `SELECT local_id, conversation_id, role, text, local_response_id, attachments_json, created_at
       FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC`,
    )
    .all(conversationId) as Array<{
    local_id: string;
    conversation_id: string;
    role: "user" | "assistant";
    text: string;
    local_response_id: string | null;
    attachments_json: string;
    created_at: string;
  }>;

  const artifactRows = db
    .prepare(
      `SELECT local_id, local_response_id, conversation_id, owner_session_id, provider_artifact_id,
              revision, kind, title, files_json, error, created_at, updated_at
       FROM artifacts WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC`,
    )
    .all(conversationId) as unknown as ArtifactRow[];

  const artifactsByResponse = new Map<string, ArtifactDTO[]>();
  const allArtifacts: ArtifactDTO[] = [];
  for (const aRow of artifactRows) {
    const dto = mapArtifactRow(aRow);
    allArtifacts.push(dto);
    const list = artifactsByResponse.get(dto.localResponseId) ?? [];
    list.push(dto);
    artifactsByResponse.set(dto.localResponseId, list);
  }

  const respRows = db
    .prepare(
      `SELECT local_id, conversation_id, provider_response_id, provider_conversation_id, status, phase,
              sequence, output_text, operations_json, pending_inputs_json, plans_json, final_artifact_ids_json,
              error_json, partial_errors_json, observation_state, has_pending_submission,
              started_at, updated_at, completed_at
       FROM responses WHERE conversation_id = ? ORDER BY started_at ASC, rowid ASC`,
    )
    .all(conversationId) as unknown as ResponseRow[];

  const responses = respRows.map((r) => mapResponseRow(r, artifactsByResponse.get(r.local_id) ?? []));
  const finalIdsAll = new Set(responses.flatMap((r) => r.finalArtifactIds ?? []));
  const decoratedAllArtifacts = finalIdsAll.size > 0
    ? allArtifacts.map((a) => (finalIdsAll.has(a.localId) ? { ...a, isFinal: true } : a))
    : allArtifacts;
  const activeResponse = [...responses].reverse().find((r) => isActiveStatus(r.status));

  const messages: MessageDTO[] = msgRows.map((m) => ({
    localId: m.local_id,
    conversationId: m.conversation_id,
    role: m.role,
    text: m.text,
    localResponseId: m.local_response_id,
    attachments: safeJsonParse<MessageAttachmentDTO[]>(m.attachments_json, []),
    createdAt: m.created_at,
  }));

  return {
    localId: conv.local_id,
    title: conv.title,
    providerConversationLinked: Boolean(conv.provider_conversation_id),
    messages,
    responses,
    artifacts: decoratedAllArtifacts,
    activeResponseId: activeResponse?.localId ?? null,
    createdAt: conv.created_at,
    updatedAt: conv.updated_at,
  };
}

export function getOwnedResponseRow(
  ownerSessionId: string,
  responseId: string,
): { response: ResponseRow; conversation: ConversationRow } {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const resp = (userId
    ? db
        .prepare(
          `SELECT r.local_id, r.conversation_id, r.provider_response_id, r.provider_conversation_id, r.status, r.phase,
                  r.sequence, r.output_text, r.operations_json, r.pending_inputs_json, r.plans_json, r.final_artifact_ids_json,
                  r.error_json, r.partial_errors_json, r.observation_state, r.has_pending_submission,
                  r.started_at, r.updated_at, r.completed_at
           FROM responses r
           JOIN conversations c ON c.local_id = r.conversation_id
           WHERE r.local_id = ? AND (c.owner_session_id = ? OR c.user_id = ?)`,
        )
        .get(responseId, ownerSessionId, userId)
    : db
        .prepare(
          `SELECT r.local_id, r.conversation_id, r.provider_response_id, r.provider_conversation_id, r.status, r.phase,
                  r.sequence, r.output_text, r.operations_json, r.pending_inputs_json, r.plans_json, r.final_artifact_ids_json,
                  r.error_json, r.partial_errors_json, r.observation_state, r.has_pending_submission,
                  r.started_at, r.updated_at, r.completed_at
           FROM responses r
           JOIN conversations c ON c.local_id = r.conversation_id
           WHERE r.local_id = ? AND c.owner_session_id = ?`,
        )
        .get(responseId, ownerSessionId)) as ResponseRow | undefined;

  if (!resp) {
    throw new AppError({
      status: 404,
      code: "RESPONSE_NOT_FOUND",
      message: "Generation not found.",
    });
  }

  const conv = getOwnedConversationRow(ownerSessionId, resp.conversation_id);
  return { response: resp, conversation: conv };
}

export function getResponseSnapshotDto(responseId: string): ResponseSnapshotDTO | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT local_id, conversation_id, provider_response_id, provider_conversation_id, status, phase,
              sequence, output_text, operations_json, pending_inputs_json, plans_json, final_artifact_ids_json,
              error_json, partial_errors_json, observation_state, has_pending_submission,
              started_at, updated_at, completed_at
       FROM responses WHERE local_id = ?`,
    )
    .get(responseId) as ResponseRow | undefined;
  if (!row) return null;

  const artifactRows = db
    .prepare(
      `SELECT local_id, local_response_id, conversation_id, owner_session_id, provider_artifact_id,
              revision, kind, title, files_json, error, created_at, updated_at
       FROM artifacts WHERE local_response_id = ? ORDER BY created_at ASC, rowid ASC`,
    )
    .all(responseId) as unknown as ArtifactRow[];

  return mapResponseRow(row, artifactRows.map(mapArtifactRow));
}

export function getExistingArtifactIdMap(localResponseId: string): Map<string, string> {
  const db = getDb();
  const rows = db
    .prepare("SELECT local_id, provider_artifact_id FROM artifacts WHERE local_response_id = ?")
    .all(localResponseId) as Array<{ local_id: string; provider_artifact_id: string }>;
  const map = new Map<string, string>();
  for (const r of rows) {
    map.set(r.provider_artifact_id, r.local_id);
  }
  return map;
}

export function getOwnedArtifactRow(ownerSessionId: string, artifactId: string): ArtifactRow {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT local_id, local_response_id, conversation_id, owner_session_id, provider_artifact_id,
              revision, kind, title, files_json, error, created_at, updated_at
       FROM artifacts WHERE local_id = ? AND owner_session_id = ?`,
    )
    .get(artifactId, ownerSessionId) as ArtifactRow | undefined;
  if (!row) {
    throw new AppError({
      status: 404,
      code: "ARTIFACT_NOT_FOUND",
      message: "Media artifact not found.",
    });
  }
  return row;
}

export function getOwnedUploadRow(ownerSessionId: string, uploadId: string): UploadRow {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT local_id, owner_session_id, provider_url, mime_type, size_bytes, filename, created_at, expires_at
       FROM uploads WHERE local_id = ? AND owner_session_id = ?`,
    )
    .get(uploadId, ownerSessionId) as UploadRow | undefined;
  if (!row || (row.expires_at && Date.parse(row.expires_at) <= Date.now())) {
    throw new AppError({
      status: 404,
      code: "UPLOAD_NOT_FOUND",
      message: "Attached file not found or expired. Please attach it again.",
    });
  }
  return row;
}

export function insertUploadRecord(params: {
  ownerSessionId: string;
  providerUrl: string;
  mimeType: string;
  sizeBytes: number;
  filename: string;
  expiresAt?: string | null;
}): UploadedReferenceDTO {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO uploads (local_id, owner_session_id, provider_url, mime_type, size_bytes, filename, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, params.ownerSessionId, params.providerUrl, params.mimeType, params.sizeBytes, params.filename, now, params.expiresAt ?? null);

  return {
    localId: id,
    name: params.filename,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    previewUrl: params.providerUrl,
    createdAt: now,
  };
}

/**
 * Persists a normalized snapshot monotonically per response.
 * Ignores strictly older sequence numbers so late out-of-order updates never regress UI.
 */
export function persistNormalizedSnapshot(
  ownerSessionId: string,
  snapshot: ResponseSnapshotDTO,
): ResponseSnapshotDTO {
  const db = getDb();
  return runInTransaction(db, () => saveSnapshot(ownerSessionId, snapshot));
}

function saveSnapshot(ownerSessionId: string, snapshot: ResponseSnapshotDTO): ResponseSnapshotDTO {
  const db = getDb();
  const { response: current, conversation: conv } = getOwnedResponseRow(ownerSessionId, snapshot.localId);
  if (current.conversation_id !== snapshot.conversationId ||
      (current.provider_response_id && current.provider_response_id !== snapshot.providerResponseId)) {
    throw new AppError({ status: 409, code: "RESPONSE_ID_MISMATCH", message: "Unexpected generation identity." });
  }
  if (!isActiveStatus(current.status as ResponseStatus) && isActiveStatus(snapshot.status)) {
    return getResponseSnapshotDto(snapshot.localId)!;
  }
  if (
    conv?.provider_conversation_id &&
    snapshot.providerConversationId &&
    conv.provider_conversation_id !== snapshot.providerConversationId
  ) {
    throw new AppError({
      status: 409,
      code: "CONVERSATION_ID_MISMATCH",
      message: "The provider returned an unexpected conversation identifier. Reconcile before continuing.",
    });
  }

  // A late poll from before an answer must not unlock a second answer.
  if (current.has_pending_submission && snapshot.status === "waiting_for_input" &&
      !snapshot.hasPendingSubmission && snapshot.sequence <= current.sequence) {
    return getResponseSnapshotDto(snapshot.localId)!;
  }
  // Reject strictly stale sequence numbers for the same provider response
  if (
    current.provider_response_id &&
    snapshot.providerResponseId === current.provider_response_id &&
    current.sequence > snapshot.sequence
  ) {
    return getResponseSnapshotDto(snapshot.localId) ?? snapshot;
  }

  const now = new Date().toISOString();

  db.prepare(
    `UPDATE responses
     SET provider_response_id = COALESCE(?, provider_response_id),
         provider_conversation_id = COALESCE(?, provider_conversation_id),
         status = ?,
         phase = ?,
         sequence = ?,
         output_text = ?,
         operations_json = ?,
         pending_inputs_json = ?,
         plans_json = ?,
         final_artifact_ids_json = ?,
         error_json = ?,
         partial_errors_json = ?,
         observation_state = ?,
         has_pending_submission = ?,
         updated_at = ?,
         completed_at = COALESCE(?, completed_at)
     WHERE local_id = ?`,
  ).run(
    snapshot.providerResponseId,
    snapshot.providerConversationId,
    snapshot.status,
    snapshot.phase,
    snapshot.sequence,
    snapshot.outputText,
    JSON.stringify(snapshot.operations),
    JSON.stringify(snapshot.pendingInputs),
    JSON.stringify(snapshot.plans ?? []),
    JSON.stringify(snapshot.finalArtifactIds ?? []),
    snapshot.error ? JSON.stringify(snapshot.error) : null,
    JSON.stringify(snapshot.partialErrors),
    snapshot.observationState,
    snapshot.hasPendingSubmission ? 1 : 0,
    now,
    snapshot.completedAt,
    snapshot.localId,
  );

  if (snapshot.providerConversationId && !conv?.provider_conversation_id) {
    db.prepare("UPDATE conversations SET provider_conversation_id = ?, updated_at = ? WHERE local_id = ?").run(
      snapshot.providerConversationId,
      now,
      snapshot.conversationId,
    );
  } else {
    db.prepare("UPDATE conversations SET updated_at = ? WHERE local_id = ?").run(now, snapshot.conversationId);
  }

  const upsertArt = db.prepare(
    `INSERT INTO artifacts (
       local_id, local_response_id, conversation_id, owner_session_id, provider_artifact_id,
       revision, kind, title, files_json, error, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(local_response_id, provider_artifact_id) DO UPDATE SET
       revision = excluded.revision,
       kind = excluded.kind,
       title = COALESCE(excluded.title, artifacts.title),
       files_json = CASE WHEN excluded.files_json = '[]' THEN artifacts.files_json ELSE excluded.files_json END,
       error = excluded.error,
       updated_at = excluded.updated_at`,
  );

  for (const art of snapshot.artifacts) {
    upsertArt.run(
      art.localId,
      snapshot.localId,
      snapshot.conversationId,
      ownerSessionId,
      art.providerArtifactId,
      art.revision ?? null,
      art.kind,
      art.title ?? null,
      JSON.stringify(art.files),
      art.error ?? null,
      art.createdAt || now,
      now,
    );
  }

  // Upsert or update the single assistant message row linked to this local response
  const existingMsg = db
    .prepare("SELECT local_id FROM messages WHERE local_response_id = ? AND role = 'assistant'")
    .get(snapshot.localId) as { local_id: string } | undefined;

  if (existingMsg) {
    db.prepare("UPDATE messages SET text = ? WHERE local_id = ?").run(snapshot.outputText, existingMsg.local_id);
  } else if (snapshot.outputText || snapshot.artifacts.length > 0 || snapshot.pendingInputs.length > 0 || snapshot.error) {
    db.prepare(
      `INSERT INTO messages (local_id, conversation_id, role, text, local_response_id, attachments_json, created_at)
       VALUES (?, ?, 'assistant', ?, ?, '[]', ?)`,
    ).run(crypto.randomUUID(), snapshot.conversationId, snapshot.outputText, snapshot.localId, snapshot.startedAt);
  }

  return getResponseSnapshotDto(snapshot.localId) ?? snapshot;
}

export function setResponseObservationState(
  responseId: string,
  state: ObservationState,
  error?: NormalizedErrorDTO | null,
): void {
  const db = getDb();
  if (state === "expired") {
    // A missing provider record ends observation, without claiming cancellation.
    db.prepare(`UPDATE responses SET observation_state = 'expired', error_json = ?,
      status = 'incomplete', phase = 'terminal', pending_inputs_json = '[]', has_pending_submission = 0,
      updated_at = ?, completed_at = ? WHERE local_id = ? AND completed_at IS NULL`)
      .run(JSON.stringify(error), new Date().toISOString(), new Date().toISOString(), responseId);
    return;
  }
  if (state === "pending_submission") {
    db.prepare("UPDATE responses SET has_pending_submission = 1 WHERE local_id = ?").run(responseId);
  }
  if (error !== undefined) {
    db.prepare("UPDATE responses SET observation_state = ?, error_json = ?, updated_at = ? WHERE local_id = ?").run(
      state,
      error ? JSON.stringify(error) : null,
      new Date().toISOString(),
      responseId,
    );
  } else {
    db.prepare("UPDATE responses SET observation_state = ?, updated_at = ? WHERE local_id = ?").run(
      state,
      new Date().toISOString(),
      responseId,
    );
  }
}

export function findCommand(ownerSessionId: string, commandId: string): CommandRow | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT command_id, owner_session_id, conversation_id, local_response_id, kind,
              request_json, request_hash, idempotency_key, state, provider_response_id,
              last_error_json, created_at, updated_at
       FROM commands WHERE owner_session_id = ? AND command_id = ?`,
    )
    .get(ownerSessionId, commandId) as CommandRow | undefined;
  return row ?? null;
}

export function findLatestCommand(
  localResponseId: string,
  kind?: CommandRow["kind"],
): CommandRow | null {
  const db = getDb();
  const row = (kind
    ? db
        .prepare(
          `SELECT command_id, owner_session_id, conversation_id, local_response_id, kind,
                  request_json, request_hash, idempotency_key, state, provider_response_id,
                  last_error_json, created_at, updated_at
           FROM commands WHERE local_response_id = ? AND kind = ?
           ORDER BY created_at DESC, rowid DESC LIMIT 1`,
        )
        .get(localResponseId, kind)
    : db
        .prepare(
          `SELECT command_id, owner_session_id, conversation_id, local_response_id, kind,
                  request_json, request_hash, idempotency_key, state, provider_response_id,
                  last_error_json, created_at, updated_at
           FROM commands WHERE local_response_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT 1`,
        )
        .get(localResponseId)) as CommandRow | undefined;
  return row ?? null;
}

export function updateCommandState(
  ownerSessionId: string,
  commandId: string,
  state: CommandRow["state"],
  providerResponseId?: string | null,
  lastError?: NormalizedErrorDTO | null,
): void {
  const db = getDb();
  db.prepare(
    `UPDATE commands
     SET state = ?,
         provider_response_id = COALESCE(?, provider_response_id),
         last_error_json = ?,
         updated_at = ?
     WHERE owner_session_id = ? AND command_id = ?`,
  ).run(
    state,
    providerResponseId ?? null,
    lastError ? JSON.stringify(lastError) : null,
    new Date().toISOString(),
    ownerSessionId,
    commandId,
  );
}

const MAX_RECIPES_PER_SESSION = 30;

interface RecipeRow {
  local_id: string;
  owner_session_id: string;
  name: string;
  prompt: string;
  intent: CreativeIntent;
  created_at: string;
  updated_at: string;
}

function mapRecipeRow(row: RecipeRow): RecipeDTO {
  return {
    localId: row.local_id,
    name: row.name,
    prompt: row.prompt,
    intent: row.intent,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listOwnedRecipes(ownerSessionId: string): RecipeDTO[] {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const query = `SELECT local_id, owner_session_id, name, prompt, intent, created_at, updated_at
       FROM recipes
       WHERE ${userId ? "(owner_session_id = ? OR user_id = ?)" : "owner_session_id = ?"}
       ORDER BY updated_at DESC, rowid DESC
       LIMIT ?`;
  const rows = (userId
    ? db.prepare(query).all(ownerSessionId, userId, MAX_RECIPES_PER_SESSION)
    : db.prepare(query).all(ownerSessionId, MAX_RECIPES_PER_SESSION)) as unknown as RecipeRow[];
  return rows.map(mapRecipeRow);
}

export function createOwnedRecipe(
  ownerSessionId: string,
  input: { name: string; prompt: string; intent: CreativeIntent },
): RecipeDTO {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const countRow = (userId
    ? db.prepare("SELECT COUNT(*) AS cnt FROM recipes WHERE owner_session_id = ? OR user_id = ?").get(ownerSessionId, userId)
    : db.prepare("SELECT COUNT(*) AS cnt FROM recipes WHERE owner_session_id = ?").get(ownerSessionId)) as { cnt: number };
  if (Number(countRow.cnt) >= MAX_RECIPES_PER_SESSION) {
    throw new AppError({
      status: 422,
      code: "RECIPE_LIMIT_REACHED",
      message: `You can save up to ${MAX_RECIPES_PER_SESSION} recipes per session. Delete an older recipe to save another.`,
    });
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO recipes (local_id, owner_session_id, user_id, name, prompt, intent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, ownerSessionId, userId, input.name, input.prompt, input.intent, now, now);

  return {
    localId: id,
    name: input.name,
    prompt: input.prompt,
    intent: input.intent,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateOwnedRecipe(
  ownerSessionId: string,
  recipeId: string,
  patch: { name?: string; prompt?: string; intent?: CreativeIntent },
): RecipeDTO {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const existing = (userId
    ? db
        .prepare(
          `SELECT local_id, owner_session_id, name, prompt, intent, created_at, updated_at
           FROM recipes WHERE local_id = ? AND (owner_session_id = ? OR user_id = ?)`,
        )
        .get(recipeId, ownerSessionId, userId)
    : db
        .prepare(
          `SELECT local_id, owner_session_id, name, prompt, intent, created_at, updated_at
           FROM recipes WHERE local_id = ? AND owner_session_id = ?`,
        )
        .get(recipeId, ownerSessionId)) as unknown as RecipeRow | undefined;
  if (!existing) {
    throw new AppError({ status: 404, code: "RECIPE_NOT_FOUND", message: "Saved recipe not found." });
  }
  const now = new Date().toISOString();
  const name = patch.name ?? existing.name;
  const prompt = patch.prompt ?? existing.prompt;
  const intent = patch.intent ?? existing.intent;
  db.prepare("UPDATE recipes SET name = ?, prompt = ?, intent = ?, updated_at = ? WHERE local_id = ?").run(
    name,
    prompt,
    intent,
    now,
    recipeId,
  );

  return {
    localId: recipeId,
    name,
    prompt,
    intent,
    createdAt: existing.created_at,
    updatedAt: now,
  };
}

export function deleteOwnedRecipe(ownerSessionId: string, recipeId: string): void {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const info = userId
    ? db.prepare("DELETE FROM recipes WHERE local_id = ? AND (owner_session_id = ? OR user_id = ?)").run(recipeId, ownerSessionId, userId)
    : db.prepare("DELETE FROM recipes WHERE local_id = ? AND owner_session_id = ?").run(recipeId, ownerSessionId);
  if (Number(info.changes) === 0) {
    throw new AppError({ status: 404, code: "RECIPE_NOT_FOUND", message: "Saved recipe not found." });
  }
}

export function listOwnedLibraryArtifacts(ownerSessionId: string, limit = 60): LibraryArtifactDTO[] {
  const db = getDb();
  const userId = getSessionUserId(ownerSessionId);
  const query = `SELECT a.local_id, a.local_response_id, a.conversation_id, a.owner_session_id,
              a.provider_artifact_id, a.revision, a.kind, a.title, a.files_json, a.error,
              a.created_at, a.updated_at,
              c.title AS conversation_title,
              r.final_artifact_ids_json AS final_ids_json,
              (SELECT m.text FROM messages m
               WHERE m.local_response_id = a.local_response_id AND m.role = 'user'
               ORDER BY m.created_at ASC LIMIT 1) AS prompt_hint
       FROM artifacts a
       JOIN conversations c ON c.local_id = a.conversation_id
       LEFT JOIN responses r ON r.local_id = a.local_response_id
       WHERE ${userId ? "(a.owner_session_id = ? OR c.user_id = ?)" : "a.owner_session_id = ?"} AND c.archived_at IS NULL
       ORDER BY a.created_at DESC, a.rowid DESC
       LIMIT ?`;
  const rows = (userId
    ? db.prepare(query).all(ownerSessionId, userId, Math.min(Math.max(limit, 1), 120))
    : db.prepare(query).all(ownerSessionId, Math.min(Math.max(limit, 1), 120))) as unknown as Array<
    ArtifactRow & { conversation_title: string; final_ids_json: string | null; prompt_hint: string | null }
  >;

  return rows.map((row) => {
    const finalIds = safeJsonParse<string[]>(row.final_ids_json, []);
    return {
      ...mapArtifactRow(row),
      isFinal: finalIds.includes(row.local_id),
      conversationId: row.conversation_id,
      conversationTitle: row.conversation_title,
      promptHint: row.prompt_hint ?? undefined,
    };
  });
}
