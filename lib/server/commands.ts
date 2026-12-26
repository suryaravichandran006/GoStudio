import "server-only";
import sharp from "sharp";
import { thumbnail } from "@/lib/shared/media";
import crypto from "node:crypto";
import type { AgentAnswer, AgentInputContent, AgentRequest } from "@fal-ai/client";
import type {
  AgentModelOptionDTO,
  AnswerInputPayload,
  ArtifactDTO,
  GenerationSettingsDTO,
  GenerationSummaryDTO,
  MessageAttachmentDTO,
  PlanBlockDTO,
  ResponseSnapshotDTO,
  UploadedReferenceDTO,
} from "@/lib/shared/contracts";
import { isActiveStatus, isTerminalStatus } from "@/lib/shared/presentation";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  deriveConversationTitle,
  detectMediaMimeFromBytes,
  sanitizeDisplayFilename,
} from "@/lib/shared/validation";
import { getDb, runInTransaction } from "./db";
import { getServerEnv } from "./env";
import { AppError } from "./errors";
import { getFalAgentAdapter, translateProviderError } from "./fal/adapter";
import { normalizeAgentResponse, normalizeArtifact } from "./fal/normalize";
import { commitStartQuota, releaseStartQuota, reserveStartQuota } from "./quota";
import {
  findCommand,
  findLatestCommand,
  getExistingArtifactIdMap,
  getOwnedArtifactRow,
  getOwnedConversationRow,
  getOwnedResponseRow,
  getOwnedUploadRow,
  getResponseSnapshotDto,
  insertUploadRecord,
  mapArtifactRow,
  persistNormalizedSnapshot,
  setResponseObservationState,
  updateCommandState,
} from "./repositories";

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export interface SendMessageCommandInput {
  ownerSessionId: string;
  conversationId: string;
  commandId: string;
  text: string;
  attachments: Array<
    | { kind: "upload"; uploadId: string }
    | { kind: "url"; url: string; label?: string }
    | { kind: "artifact"; artifactId: string }
  >;
  settings?: GenerationSettingsDTO;
}

export interface SendMessageResult {
  conversationId: string;
  localResponseId: string;
  snapshot: ResponseSnapshotDTO;
  replayed: boolean;
}

/**
 * Journals and submits a new agent response safely with idempotency, ownership, and quota checks.
 * Never holds a SQLite transaction open across network I/O.
 */
export async function sendMessageCommand(input: SendMessageCommandInput): Promise<SendMessageResult> {
  const db = getDb();
  const conv = getOwnedConversationRow(input.ownerSessionId, input.conversationId);
  const payloadFingerprint = sha256Hex(
    JSON.stringify({
      conversationId: input.conversationId,
      text: input.text,
      attachments: input.attachments,
      settings: input.settings ?? null,
    }),
  );

  // Check for existing command with same commandId first
  const existingCmd = findCommand(input.ownerSessionId, input.commandId);
  if (existingCmd) {
    if (existingCmd.request_hash !== payloadFingerprint) {
      throw new AppError({
        status: 409,
        code: "COMMAND_PAYLOAD_MISMATCH",
        message: "This submission identifier was already used with a different prompt.",
      });
    }
    const existingSnapshot = getResponseSnapshotDto(existingCmd.local_response_id);
    if (!existingSnapshot) {
      throw new AppError({
        status: 409,
        code: "COMMAND_STATE_INCONSISTENT",
        message: "Previous submission record could not be loaded.",
      });
    }
    // If the command was previously uncertain or journaled without acceptance, reconcile it now.
    if (
      (existingCmd.state === "journaled" || existingCmd.state === "uncertain") &&
      !existingSnapshot.providerResponseId
    ) {
      const recovered = await recoverResponseCommand(input.ownerSessionId, existingCmd.local_response_id);
      return {
        conversationId: existingCmd.conversation_id,
        localResponseId: existingCmd.local_response_id,
        snapshot: recovered,
        replayed: true,
      };
    }
    return {
      conversationId: existingCmd.conversation_id,
      localResponseId: existingCmd.local_response_id,
      snapshot: existingSnapshot,
      replayed: true,
    };
  }

  // Validate ownership & build structured SDK request BEFORE starting write transaction
  const messageAttachments: MessageAttachmentDTO[] = [];
  const contentParts: AgentInputContent[] = [];

  if (input.text) {
    contentParts.push({ type: "input_text", text: input.text });
  }

  for (const att of input.attachments) {
    if (att.kind === "upload") {
      const upload = getOwnedUploadRow(input.ownerSessionId, att.uploadId);
      if (ALLOWED_IMAGE_MIME_TYPES.has(upload.mime_type)) {
        contentParts.push({ type: "input_image", image_url: upload.provider_url });
      } else {
        contentParts.push({ type: "input_file", file_url: upload.provider_url, mime_type: upload.mime_type });
      }
      messageAttachments.push({
        id: upload.local_id,
        kind: "upload",
        name: upload.filename,
        mimeType: upload.mime_type,
        sizeBytes: upload.size_bytes,
        previewUrl: ALLOWED_IMAGE_MIME_TYPES.has(upload.mime_type) ? upload.provider_url : undefined,
      });
    } else if (att.kind === "url") {
      contentParts.push({ type: "input_image", image_url: att.url });
      messageAttachments.push({
        id: crypto.randomUUID(),
        kind: "url",
        name: att.label || (() => {
          try {
            return new URL(att.url).hostname;
          } catch {
            return "Image URL";
          }
        })(),
        referenceUrl: att.url,

      });
    } else if (att.kind === "artifact") {
      const art = getOwnedArtifactRow(input.ownerSessionId, att.artifactId);
      if (art.conversation_id !== input.conversationId) {
        throw new AppError({
          status: 422,
          code: "ARTIFACT_WRONG_CONVERSATION",
          message: "You can only refine artifacts from this conversation.",
        });
      }
      const artDto = mapArtifactRow(art);
      const part: AgentInputContent = {
        type: "fal.input_artifact",
        artifact_id: art.provider_artifact_id,
        ...(art.revision === 1 ? { revision: 1 } : {}),
      };
      contentParts.push(part);
      messageAttachments.push({
        id: art.local_id,
        kind: "artifact",
        name: art.title || (art.kind === "video" ? "Referenced video" : "Referenced image"),
        mimeType: artDto.primaryFile?.mimeType,
        previewUrl: thumbnail(artDto.files),
        sourceArtifactId: art.local_id,
      });
    }
  }

  const settings = input.settings;
  const hasPrefs = Boolean(
    settings &&
      (settings.aspectRatio ||
        settings.resolution ||
        typeof settings.duration === "number" ||
        typeof settings.generateAudio === "boolean"),
  );
  const hasOverrides = Boolean(hasPrefs || typeof settings?.reviewBeforeGenerating === "boolean");
  const hasFalOpts = Boolean(hasOverrides || (settings?.skills && settings.skills.length > 0));

  const sdkRequest: AgentRequest = {
    ...(conv.provider_conversation_id ? { conversation: conv.provider_conversation_id } : {}),
    ...(settings?.model ? { model: settings.model } : {}),
    ...(hasFalOpts
      ? {
          fal: {
            ...(hasOverrides
              ? {
                  generation_settings_overrides: {
                    ...(hasPrefs
                      ? {
                          preferences: {
                            ...(settings?.aspectRatio ? { aspect_ratio: settings.aspectRatio } : {}),
                            ...(settings?.resolution ? { resolution: settings.resolution } : {}),
                            ...(typeof settings?.duration === "number" ? { duration: settings.duration } : {}),
                            ...(typeof settings?.generateAudio === "boolean"
                              ? { generate_audio: settings.generateAudio }
                              : {}),
                          },
                        }
                      : {}),
                    ...(typeof settings?.reviewBeforeGenerating === "boolean"
                      ? { reviewBeforeGenerating: settings.reviewBeforeGenerating }
                      : {}),
                  },
                }
              : {}),
            ...(settings?.skills && settings.skills.length > 0 ? { skills: settings.skills } : {}),
          },
        }
      : {}),
    input:
      messageAttachments.length === 0
        ? input.text
        : [{ role: "user", content: contentParts }],
  };

  const nowIso = new Date().toISOString();
  const localResponseId = crypto.randomUUID();
  const userMessageId = crypto.randomUUID();
  const idempotencyKey = `frame_cmd_${crypto.randomUUID()}`;
  const serializedRequest = JSON.stringify(sdkRequest);

  // Transaction: enforce one active response in conversation, reserve quota, journal command & optimistic rows.
  runInTransaction(db, () => {
    const activeInConv = db
      .prepare(
        `SELECT local_id FROM responses
         WHERE conversation_id = ?
           AND status IN ('starting', 'queued', 'in_progress', 'waiting_for_input', 'cancelling')
         LIMIT 1`,
      )
      .get(input.conversationId) as { local_id: string } | undefined;

    if (activeInConv) {
      throw new AppError({
        status: 409,
        code: "ACTIVE_RESPONSE_EXISTS",
        message: "Wait for the current response to finish or stop it before sending another prompt.",
        retryable: false,
        recoverable: true,
      });
    }

    reserveStartQuota(input.ownerSessionId, localResponseId, nowIso);

    // Derive title from first prompt
    if (conv.title === "New conversation" && input.text) {
      db.prepare("UPDATE conversations SET title = ?, updated_at = ? WHERE local_id = ?").run(
        deriveConversationTitle(input.text),
        nowIso,
        input.conversationId,
      );
    } else {
      db.prepare("UPDATE conversations SET updated_at = ? WHERE local_id = ?").run(nowIso, input.conversationId);
    }

    db.prepare(
      `INSERT INTO responses (
         local_id, conversation_id, provider_response_id, provider_conversation_id,
         status, phase, sequence, output_text, operations_json, pending_inputs_json,
         error_json, partial_errors_json, observation_state, has_pending_submission,
         started_at, updated_at, completed_at
       ) VALUES (?, ?, NULL, ?, 'starting', 'starting', -1, '', '[]', '[]', NULL, '[]', 'idle', 0, ?, ?, NULL)`,
    ).run(localResponseId, input.conversationId, conv.provider_conversation_id, nowIso, nowIso);

    db.prepare(
      `INSERT INTO messages (local_id, conversation_id, role, text, local_response_id, attachments_json, created_at)
       VALUES (?, ?, 'user', ?, ?, ?, ?)`,
    ).run(userMessageId, input.conversationId, input.text, localResponseId, JSON.stringify(messageAttachments), nowIso);

    db.prepare(
      `INSERT INTO commands (
         command_id, owner_session_id, conversation_id, local_response_id, kind,
         request_json, request_hash, idempotency_key, state, provider_response_id,
         last_error_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'create_response', ?, ?, ?, 'journaled', NULL, NULL, ?, ?)`,
    ).run(
      input.commandId,
      input.ownerSessionId,
      input.conversationId,
      localResponseId,
      serializedRequest,
      payloadFingerprint,
      idempotencyKey,
      nowIso,
      nowIso,
    );
  });

  // Network call outside DB transaction
  const adapter = getFalAgentAdapter();
  try {
    updateCommandState(input.ownerSessionId, input.commandId, "submitted");
    const view = await adapter.createResponse(sdkRequest, {
      idempotencyKey,
      timeoutMs: 30_000,
    });

    const normalized = normalizeAgentResponse({
      view,
      localResponseId,
      localConversationId: input.conversationId,
      startedAt: nowIso,
      existingArtifactIdMap: getExistingArtifactIdMap(localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });

    const saved = persistNormalizedSnapshot(input.ownerSessionId, normalized.snapshot);
    updateCommandState(input.ownerSessionId, input.commandId, "accepted", view.id, null);
    commitStartQuota(localResponseId);

    return {
      conversationId: input.conversationId,
      localResponseId,
      snapshot: saved,
      replayed: false,
    };
  } catch (err) {
    const translated = translateProviderError(err);

    if (translated.providerResponseId) {
      // Provider actually accepted it before dropping the response!
      updateCommandState(
        input.ownerSessionId,
        input.commandId,
        "accepted",
        translated.providerResponseId,
        null,
      );
      commitStartQuota(localResponseId);
      const dbRef = getDb();
      dbRef
        .prepare("UPDATE responses SET provider_response_id = ?, observation_state = 'interrupted', updated_at = ? WHERE local_id = ?")
        .run(translated.providerResponseId, new Date().toISOString(), localResponseId);
      const snap = getResponseSnapshotDto(localResponseId)!;
      return {
        conversationId: input.conversationId,
        localResponseId,
        snapshot: snap,
        replayed: false,
      };
    }

    if (translated.definitive) {
      rejectStart(input.ownerSessionId, input.commandId, localResponseId, translated.appError);
      throw translated.appError;
    }

    // Uncertain acknowledgement (timeout / 5xx / network drop): DO NOT release quota or invent failure.
    const uncertainErr = {
      code: translated.appError.code,
      message: "Choose Recover to check the original request. Avoid sending a second brief.",
      recoverable: true,
      retryable: false,
    };
    updateCommandState(input.ownerSessionId, input.commandId, "uncertain", null, uncertainErr);
    setResponseObservationState(localResponseId, "interrupted", uncertainErr);

    const snap = getResponseSnapshotDto(localResponseId)!;
    return {
      conversationId: input.conversationId,
      localResponseId,
      snapshot: snap,
      replayed: false,
    };
  }
}

function rejectStart(owner: string, commandId: string, responseId: string, error: AppError) {
  const db = getDb();
  const details = { code: error.code, message: error.message, recoverable: false, retryable: false };
  const now = new Date().toISOString();
  runInTransaction(db, () => {
    const changed = db.prepare(`UPDATE responses SET status = 'failed', phase = 'terminal', error_json = ?,
      observation_state = 'error', updated_at = ?, completed_at = ?
      WHERE local_id = ? AND status = 'starting' AND provider_response_id IS NULL`)
      .run(JSON.stringify(details), now, now, responseId);
    if (!changed.changes) return;
    updateCommandState(owner, commandId, "failed_definitive", null, details);
    releaseStartQuota(responseId);
  });
}

export async function retrieveAndSyncResponse(
  ownerSessionId: string,
  localResponseId: string,
): Promise<ResponseSnapshotDTO> {
  const { response } = getOwnedResponseRow(ownerSessionId, localResponseId);
  if (!response.provider_response_id || response.has_pending_submission) {
    return getResponseSnapshotDto(localResponseId)!;
  }

  const adapter = getFalAgentAdapter();
  try {
    const view = await adapter.retrieveResponse(response.provider_response_id, { timeoutMs: 15_000 });
    const normalized = normalizeAgentResponse({
      view,
      localResponseId,
      localConversationId: response.conversation_id,
      startedAt: response.started_at,
      existingArtifactIdMap: getExistingArtifactIdMap(localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });
    return persistNormalizedSnapshot(ownerSessionId, normalized.snapshot);
  } catch (err) {
    const translated = translateProviderError(err);
    if (translated.statusCode === 404) {
      setResponseObservationState(localResponseId, "expired", {
        code: "PROVIDER_NOT_FOUND",
        message: "This result is no longer available from the provider.",
        recoverable: false,
        retryable: false,
      });
      return getResponseSnapshotDto(localResponseId)!;
    }
    setResponseObservationState(localResponseId, "interrupted");
    throw translated.appError;
  }
}

function buildValidatedAgentAnswer(
  snapshot: ResponseSnapshotDTO,
  answer: AnswerInputPayload,
): AgentAnswer {
  const pending = snapshot.status === "waiting_for_input" && snapshot.pendingInputs.find((p) => p.inputId === answer.inputId);
  if (!pending) {
    throw new AppError({
      status: 409,
      code: "STALE_INPUT_REQUEST",
      message: "This question or approval is no longer active. Refreshing the current state.",
      recoverable: true,
    });
  }

  if (answer.kind === "approval") {
    if (pending.kind !== "approval" || !pending.approval) {
      throw new AppError({
        status: 422,
        code: "INVALID_ANSWER_KIND",
        message: "This pending request requires answers rather than an approval decision.",
      });
    }
    if (answer.decision === "approve" && !pending.approval.allowApprove) {
      throw new AppError({ status: 422, code: "DECISION_NOT_ALLOWED", message: "Approve is not allowed for this request." });
    }
    if (answer.decision === "reject" && !pending.approval.allowReject) {
      throw new AppError({ status: 422, code: "DECISION_NOT_ALLOWED", message: "Reject is not allowed for this request." });
    }
    return { kind: "approval", decision: answer.decision };
  }

  if (pending.kind !== "question") {
    throw new AppError({
      status: 422,
      code: "INVALID_ANSWER_KIND",
      message: "This pending request requires an approval decision.",
    });
  }

  const submittedMap = new Map(answer.answers.map((a) => [a.questionId, a]));
  if (submittedMap.size !== answer.answers.length || submittedMap.size !== pending.questions.length) {
    throw new AppError({ status: 422, code: "INVALID_QUESTIONS", message: "Answer each current question exactly once." });
  }
  const formatted: Array<{ question_id: string; selected_option_ids: string[]; text?: string }> = [];

  for (const q of pending.questions) {
    const sub = submittedMap.get(q.id);
    if (!sub) {
      throw new AppError({
        status: 422,
        code: "MISSING_QUESTION_ANSWER",
        message: "Please answer every question before continuing.",
      });
    }
    const validIds = new Set(q.options.map((o) => o.id));
    const uniqueSelected = Array.from(new Set(sub.selectedOptionIds));
    for (const id of uniqueSelected) {
      if (!validIds.has(id)) {
        throw new AppError({
          status: 422,
          code: "INVALID_OPTION",
          message: "One of the selected options is no longer valid.",
        });
      }
    }
    if (!q.allowMultiple && uniqueSelected.length > 1) {
      throw new AppError({
        status: 422,
        code: "MULTIPLE_NOT_ALLOWED",
        message: "Select only one option for this question.",
      });
    }
    const textVal = sub.freeText?.trim();
    if (textVal && !q.allowFreeText) {
      throw new AppError({
        status: 422,
        code: "FREE_TEXT_NOT_ALLOWED",
        message: "Custom text is not accepted for this question.",
      });
    }
    if (uniqueSelected.length === 0 && !textVal) {
      throw new AppError({
        status: 422,
        code: "EMPTY_QUESTION_ANSWER",
        message: "Select an option or enter a response for each question.",
      });
    }
    formatted.push({
      question_id: q.id,
      selected_option_ids: uniqueSelected,
      ...(textVal ? { text: textVal } : {}),
    });
  }

  return { kind: "answers", answers: formatted };
}

export async function answerPendingInputCommand(params: {
  ownerSessionId: string;
  localResponseId: string;
  commandId: string;
  answer: AnswerInputPayload;
}): Promise<ResponseSnapshotDTO> {
  const db = getDb();
  const { response } = getOwnedResponseRow(params.ownerSessionId, params.localResponseId);
  if (!response.provider_response_id) {
    throw new AppError({
      status: 409,
      code: "RESPONSE_NOT_ACCEPTED",
      message: "This generation hasn't been confirmed yet. Recover it first.",
      recoverable: true,
    });
  }

  const requestHash = sha256Hex(
    JSON.stringify({ responseId: params.localResponseId, answer: params.answer }),
  );

  // Check for idempotent replay of the exact answer command
  const existingCmd = findCommand(params.ownerSessionId, params.commandId);
  let sdkPayload: { input_request_id: string; answer: AgentAnswer };
  let idempotencyKey: string;

  if (existingCmd) {
    if (existingCmd.request_hash !== requestHash) {
      throw new AppError({
        status: 409,
        code: "COMMAND_PAYLOAD_MISMATCH",
        message: "This answer identifier was already used with a different answer.",
      });
    }
    if (existingCmd.state === "accepted" || existingCmd.state === "failed_definitive") {
      return getResponseSnapshotDto(params.localResponseId)!;
    }
    sdkPayload = JSON.parse(existingCmd.request_json) as { input_request_id: string; answer: AgentAnswer };
    idempotencyKey = existingCmd.idempotency_key;
  } else {
    // Re-sync live snapshot before accepting answer so stale selections are blocked
    let liveSnap = getResponseSnapshotDto(params.localResponseId)!;
    if (!liveSnap.hasPendingSubmission) {
      liveSnap = await retrieveAndSyncResponse(params.ownerSessionId, params.localResponseId);
    }
    if (liveSnap.hasPendingSubmission || getResponseSnapshotDto(params.localResponseId)?.hasPendingSubmission) {
      throw new AppError({ status: 409, code: "ANSWER_PENDING", message: "Resume the saved answer before submitting another." });
    }
    const agentAnswer = buildValidatedAgentAnswer(liveSnap, params.answer);
    sdkPayload = { input_request_id: params.answer.inputId, answer: agentAnswer };
    idempotencyKey = `frame_ans_${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO commands (
         command_id, owner_session_id, conversation_id, local_response_id, kind,
         request_json, request_hash, idempotency_key, state, provider_response_id,
         last_error_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'answer_input', ?, ?, ?, 'journaled', ?, NULL, ?, ?)`,
    ).run(
      params.commandId,
      params.ownerSessionId,
      response.conversation_id,
      params.localResponseId,
      JSON.stringify(sdkPayload),
      requestHash,
      idempotencyKey,
      response.provider_response_id,
      nowIso,
      nowIso,
    );
  }

  const adapter = getFalAgentAdapter();
  try {
    updateCommandState(params.ownerSessionId, params.commandId, "submitted");
    setResponseObservationState(params.localResponseId, "pending_submission");
    const view = await adapter.answerResponse(response.provider_response_id, sdkPayload, {
      idempotencyKey,
      timeoutMs: 25_000,
    });
    const normalized = normalizeAgentResponse({
      view,
      localResponseId: params.localResponseId,
      localConversationId: response.conversation_id,
      startedAt: response.started_at,
      existingArtifactIdMap: getExistingArtifactIdMap(params.localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });
    const saved = persistNormalizedSnapshot(params.ownerSessionId, normalized.snapshot);
    updateCommandState(
      params.ownerSessionId,
      params.commandId,
      saved.hasPendingSubmission ? "uncertain" : "accepted",
      view.id,
      saved.error,
    );
    return saved;
  } catch (err) {
    const translated = translateProviderError(err);
    const errDto = {
      code: translated.appError.code,
      message: translated.appError.message,
      recoverable: !translated.definitive,
      retryable: false,
    };
    updateCommandState(
      params.ownerSessionId,
      params.commandId,
      translated.definitive ? "failed_definitive" : "uncertain",
      response.provider_response_id,
      errDto,
    );
    if (translated.definitive || translated.statusCode === 409) {
      db.prepare("UPDATE responses SET has_pending_submission = 0, observation_state = 'idle' WHERE local_id = ?")
        .run(params.localResponseId);
    } else {
      setResponseObservationState(params.localResponseId, "pending_submission", errDto);
    }
    throw translated.appError;
  }
}

export async function cancelResponseCommand(
  ownerSessionId: string,
  localResponseId: string,
): Promise<ResponseSnapshotDTO> {
  const { response } = getOwnedResponseRow(ownerSessionId, localResponseId);
  if (!response.provider_response_id) {
    throw new AppError({
      status: 409,
      code: "RESPONSE_NOT_ACCEPTED",
      message: "This request has not been confirmed yet. Recover it before stopping.",
      recoverable: true,
    });
  }

  const currentStatus = response.status as ResponseSnapshotDTO["status"];
  if (isTerminalStatus(currentStatus) || currentStatus === "cancelling") {
    return getResponseSnapshotDto(localResponseId)!;
  }

  const adapter = getFalAgentAdapter();
  const idempotencyKey = `frame_cancel_${response.provider_response_id}`;
  try {
    const view = await adapter.cancelResponse(response.provider_response_id, {
      idempotencyKey,
      timeoutMs: 15_000,
    });
    const normalized = normalizeAgentResponse({
      view,
      localResponseId,
      localConversationId: response.conversation_id,
      startedAt: response.started_at,
      existingArtifactIdMap: getExistingArtifactIdMap(localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });
    return persistNormalizedSnapshot(ownerSessionId, normalized.snapshot);
  } catch (err) {
    const translated = translateProviderError(err);
    throw translated.appError;
  }
}

/**
 * Recovers an interrupted or uncertain command without creating a second paid job.
 * - If provider_response_id is known AND has pending_submission -> retries the exact saved answer.
 * - If provider_response_id is known -> retrieves current provider state.
 * - If provider_response_id is unknown -> replays exact journaled create request + idempotencyKey.
 */
export async function recoverResponseCommand(
  ownerSessionId: string,
  localResponseId: string,
): Promise<ResponseSnapshotDTO> {
  const { response } = getOwnedResponseRow(ownerSessionId, localResponseId);
  const current = getResponseSnapshotDto(localResponseId)!;
  const adapter = getFalAgentAdapter();

  if (isTerminalStatus(current.status)) return current;

  // Case 1: Answer was saved / submission failed -> retry exact saved answer
  if (current.hasPendingSubmission || current.observationState === "pending_submission") {
    const ansCmd = findLatestCommand(localResponseId, "answer_input");
    if (ansCmd && response.provider_response_id) {
      const sdkPayload = JSON.parse(ansCmd.request_json) as { input_request_id: string; answer: AgentAnswer };
      const view = await adapter.answerResponse(response.provider_response_id, sdkPayload, {
        idempotencyKey: ansCmd.idempotency_key,
        timeoutMs: 25_000,
      }).catch((error: unknown) => {
        const translated = translateProviderError(error);
        if (translated.statusCode === 409) {
          getDb().prepare("UPDATE responses SET has_pending_submission = 0, observation_state = 'idle' WHERE local_id = ?")
            .run(localResponseId);
        }
        throw translated.appError;
      });
      const normalized = normalizeAgentResponse({
        view,
        localResponseId,
        localConversationId: response.conversation_id,
        startedAt: response.started_at,
        existingArtifactIdMap: getExistingArtifactIdMap(localResponseId),
        makeLocalArtifactId: () => crypto.randomUUID(),
        observationState: "idle",
      });
      const saved = persistNormalizedSnapshot(ownerSessionId, normalized.snapshot);
      updateCommandState(
        ownerSessionId,
        ansCmd.command_id,
        saved.hasPendingSubmission ? "uncertain" : "accepted",
        view.id,
        saved.error,
      );
      return saved;
    }
  }

  // Case 2: Known provider response ID -> simply retrieve (never create a new job)
  if (response.provider_response_id) {
    return retrieveAndSyncResponse(ownerSessionId, localResponseId);
  }

  // Case 3: Uncertain create acknowledgement -> replay exact persisted request + key
  const createCmd = findLatestCommand(localResponseId, "create_response");
  if (!createCmd) {
    throw new AppError({
      status: 404,
      code: "COMMAND_NOT_FOUND",
      message: "No recoverable command found for this request.",
    });
  }

  if (createCmd.state === "failed_definitive") return current;
  const sdkRequest = JSON.parse(createCmd.request_json) as AgentRequest;
  try {
    const view = await adapter.createResponse(sdkRequest, {
      idempotencyKey: createCmd.idempotency_key,
      timeoutMs: 30_000,
    });
    const normalized = normalizeAgentResponse({
      view,
      localResponseId,
      localConversationId: response.conversation_id,
      startedAt: response.started_at,
      existingArtifactIdMap: getExistingArtifactIdMap(localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });
    const saved = persistNormalizedSnapshot(ownerSessionId, normalized.snapshot);
    updateCommandState(ownerSessionId, createCmd.command_id, "accepted", view.id, null);
    commitStartQuota(localResponseId);
    return saved;
  } catch (err) {
    const translated = translateProviderError(err);
    if (translated.providerResponseId) {
      const dbRef = getDb();
      dbRef
        .prepare("UPDATE responses SET provider_response_id = ?, observation_state = 'interrupted', updated_at = ? WHERE local_id = ?")
        .run(translated.providerResponseId, new Date().toISOString(), localResponseId);
      updateCommandState(ownerSessionId, createCmd.command_id, "accepted", translated.providerResponseId, null);
      commitStartQuota(localResponseId);
      return retrieveAndSyncResponse(ownerSessionId, localResponseId);
    }
    if (translated.definitive) rejectStart(ownerSessionId, createCmd.command_id, localResponseId, translated.appError);
    throw translated.appError;
  }
}

export async function refreshArtifactCommand(
  ownerSessionId: string,
  localArtifactId: string,
): Promise<ArtifactDTO> {
  const row = getOwnedArtifactRow(ownerSessionId, localArtifactId);
  const adapter = getFalAgentAdapter();
  try {
    const revision = row.revision === 1 ? 1 : undefined;
    const rawArt = await adapter.retrieveArtifact(row.provider_artifact_id, revision);
    if (rawArt.id !== row.provider_artifact_id) {
      throw new AppError({ status: 409, code: "ARTIFACT_ID_MISMATCH", message: "This media link could not be verified." });
    }
    const updated = normalizeArtifact(rawArt, row.local_id, row.local_response_id, row.created_at, row.error ?? undefined);
    if (!updated.primaryFile) {
      throw new AppError({ status: 410, code: "MEDIA_UNAVAILABLE", message: "No replacement link is available for this media." });
    }
    const db = getDb();
    db.prepare("UPDATE artifacts SET files_json = ?, title = COALESCE(?, title), updated_at = ? WHERE local_id = ?").run(
      JSON.stringify(updated.files),
      updated.title ?? null,
      new Date().toISOString(),
      row.local_id,
    );
    return updated;
  } catch (err) {
    const translated = translateProviderError(err);
    throw translated.appError;
  }
}

export async function uploadReferenceImageCommand(params: {
  ownerSessionId: string;
  bytes: Uint8Array;
  declaredMime: string;
  originalFilename: string;
}): Promise<UploadedReferenceDTO> {
  const env = getServerEnv();
  if (params.bytes.byteLength === 0) {
    throw new AppError({ status: 400, code: "EMPTY_FILE", message: "The selected file is empty." });
  }

  const detectedMime = detectMediaMimeFromBytes(params.bytes);
  if (!detectedMime) {
    throw new AppError({
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Supported formats: PNG, JPEG, WebP images; MP4, WebM video; MP3, WAV audio.",
    });
  }

  const isImage = ALLOWED_IMAGE_MIME_TYPES.has(detectedMime);
  const maxAllowedBytes = isImage ? env.uploadMaxBytes : env.uploadMaxVideoBytes;
  if (params.bytes.byteLength > maxAllowedBytes) {
    throw new AppError({
      status: 413,
      code: "FILE_TOO_LARGE",
      message: `${isImage ? "Images" : "Video and audio files"} must be ${Math.floor(maxAllowedBytes / (1024 * 1024))} MB or smaller.`,
    });
  }

  if (
    params.declaredMime &&
    params.declaredMime !== detectedMime &&
    !(params.declaredMime === "image/jpg" && detectedMime === "image/jpeg") &&
    !(params.declaredMime === "audio/mp3" && detectedMime === "audio/mpeg")
  ) {
    throw new AppError({
      status: 415,
      code: "MIME_MISMATCH",
      message: "The file contents do not match the declared media type.",
    });
  }

  // A signature alone also matches truncated files. Decode still images before sending bytes to storage.
  if (isImage) {
    try {
      const image = sharp(params.bytes, { limitInputPixels: 40_000_000, failOn: "warning" });
      const metadata = await image.metadata();
      if ("image/" + metadata.format !== detectedMime || (metadata.pages ?? 1) > 1) throw new Error();
      await image.stats();
    } catch {
      throw new AppError({ status: 415, code: "INVALID_IMAGE",
        message: "Choose a readable still image up to 40 megapixels." });
    }
  }

  const safeName = sanitizeDisplayFilename(params.originalFilename, isImage ? "reference.png" : "reference");
  const arrayBuffer = params.bytes.buffer.slice(
    params.bytes.byteOffset,
    params.bytes.byteOffset + params.bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: detectedMime });
  const adapter = getFalAgentAdapter();

  try {
    const providerUrl = await adapter.uploadFile(blob);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    return insertUploadRecord({
      ownerSessionId: params.ownerSessionId,
      providerUrl,
      mimeType: detectedMime,
      sizeBytes: params.bytes.byteLength,
      filename: safeName,
      expiresAt,
    });
  } catch {
    throw new AppError({
      status: 502,
      code: "UPLOAD_FAILED",
      message: "Couldn’t upload your reference file. Remove it and try again.",
      retryable: true,
    });
  }
}

export async function listAgentModelsCommand(): Promise<AgentModelOptionDTO[]> {
  const adapter = getFalAgentAdapter();
  if (!adapter.listAgentModels) {
    throw new AppError({ status: 501, code: "NOT_SUPPORTED", message: "Model discovery is unavailable." });
  }
  try {
    return await adapter.listAgentModels();
  } catch (err) {
    throw translateProviderError(err).appError;
  }
}

export async function selectFinalArtifactsCommand(params: {
  ownerSessionId: string;
  localResponseId: string;
  localArtifactIds: string[];
  expectedSequenceNumber: number;
}): Promise<ResponseSnapshotDTO> {
  const { response } = getOwnedResponseRow(params.ownerSessionId, params.localResponseId);
  if (!response.provider_response_id) {
    throw new AppError({ status: 409, code: "RESPONSE_NOT_ACCEPTED", message: "This generation hasn't completed yet." });
  }

  const db = getDb();
  const providerIds: string[] = [];
  for (const localArtId of params.localArtifactIds) {
    const art = getOwnedArtifactRow(params.ownerSessionId, localArtId);
    if (art.local_response_id !== params.localResponseId) {
      throw new AppError({ status: 422, code: "ARTIFACT_WRONG_RESPONSE", message: "Selected plates must belong to this response." });
    }
    providerIds.push(art.provider_artifact_id);
  }

  const adapter = getFalAgentAdapter();
  if (!adapter.selectFinalArtifacts) {
    // Fallback local final marking when SDK helper isn't mocked
    db.prepare("UPDATE responses SET final_artifact_ids_json = ?, updated_at = ? WHERE local_id = ?").run(
      JSON.stringify(params.localArtifactIds),
      new Date().toISOString(),
      params.localResponseId,
    );
    return getResponseSnapshotDto(params.localResponseId)!;
  }

  try {
    const view = await adapter.selectFinalArtifacts(response.provider_response_id, {
      artifact_ids: providerIds,
      expected_sequence_number: params.expectedSequenceNumber,
    });
    const normalized = normalizeAgentResponse({
      view,
      localResponseId: params.localResponseId,
      localConversationId: response.conversation_id,
      startedAt: response.started_at,
      existingArtifactIdMap: getExistingArtifactIdMap(params.localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });
    return persistNormalizedSnapshot(params.ownerSessionId, normalized.snapshot);
  } catch (err) {
    throw translateProviderError(err).appError;
  }
}

export async function updatePlanCommand(params: {
  ownerSessionId: string;
  planId: string;
  conversationId: string;
  expectedRevision: number;
  title?: string;
  steps: Array<{
    id?: string;
    label: string;
    endpointId?: string | null;
    modelPinned: boolean;
    requiresApproval: boolean;
  }>;
}): Promise<PlanBlockDTO> {
  const conv = getOwnedConversationRow(params.ownerSessionId, params.conversationId);
  if (!conv.provider_conversation_id) {
    throw new AppError({ status: 409, code: "CONVERSATION_NOT_LINKED", message: "This conversation is not yet linked to fal." });
  }
  const adapter = getFalAgentAdapter();
  if (!adapter.updatePlan) {
    throw new AppError({ status: 501, code: "PLANS_UNAVAILABLE", message: "Plan editing is unavailable." });
  }
  try {
    const updated = await adapter.updatePlan(params.planId, {
      conversation: conv.provider_conversation_id,
      expected_revision: params.expectedRevision,
      ...(params.title !== undefined ? { title: params.title } : {}),
      steps: params.steps.map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        label: s.label,
        endpoint_id: s.endpointId ?? null,
        model_pinned: s.modelPinned,
        requires_approval: s.requiresApproval,
      })),
    });
    return {
      id: updated.id,
      revision: updated.revision,
      title: updated.data.title,
      steps: updated.data.steps.map((s) => ({
        id: s.id,
        label: s.label,
        detail: s.detail,
        endpointId: s.endpoint_id ?? null,
        modelPinned: Boolean(s.model_pinned),
        requiresApproval: Boolean(s.requires_approval),
      })),
      fallbackText: updated.fallback_text,
    };
  } catch (err) {
    throw translateProviderError(err).appError;
  }
}

export async function runPlanCommand(params: {
  ownerSessionId: string;
  planId: string;
  conversationId: string;
  expectedRevision: number;
}): Promise<ResponseSnapshotDTO> {
  const conv = getOwnedConversationRow(params.ownerSessionId, params.conversationId);
  if (!conv.provider_conversation_id) {
    throw new AppError({ status: 409, code: "CONVERSATION_NOT_LINKED", message: "This conversation is not yet linked to fal." });
  }
  const adapter = getFalAgentAdapter();
  if (!adapter.runPlan) {
    throw new AppError({ status: 501, code: "PLANS_UNAVAILABLE", message: "Plan execution is unavailable." });
  }
  const nowIso = new Date().toISOString();
  const localResponseId = crypto.randomUUID();
  const db = getDb();
  runInTransaction(db, () => {
    reserveStartQuota(params.ownerSessionId, localResponseId, nowIso);
    db.prepare(
      `INSERT INTO responses (
         local_id, conversation_id, provider_response_id, provider_conversation_id,
         status, phase, sequence, output_text, operations_json, pending_inputs_json,
         plans_json, final_artifact_ids_json, error_json, partial_errors_json,
         observation_state, has_pending_submission, started_at, updated_at, completed_at
       ) VALUES (?, ?, NULL, ?, 'starting', 'starting', -1, '', '[]', '[]', '[]', '[]', NULL, '[]', 'idle', 0, ?, ?, NULL)`,
    ).run(localResponseId, params.conversationId, conv.provider_conversation_id, nowIso, nowIso);
  });
  try {
    const view = await adapter.runPlan(params.planId, {
      conversation: conv.provider_conversation_id,
      expected_revision: params.expectedRevision,
    });
    const normalized = normalizeAgentResponse({
      view,
      localResponseId,
      localConversationId: params.conversationId,
      startedAt: nowIso,
      existingArtifactIdMap: getExistingArtifactIdMap(localResponseId),
      makeLocalArtifactId: () => crypto.randomUUID(),
      observationState: "idle",
    });
    const saved = persistNormalizedSnapshot(params.ownerSessionId, normalized.snapshot);
    commitStartQuota(localResponseId);
    return saved;
  } catch (err) {
    const translated = translateProviderError(err);
    if (translated.definitive) {
      releaseStartQuota(localResponseId);
    }
    throw translated.appError;
  }
}

export async function getConversationSummaryCommand(
  ownerSessionId: string,
  conversationId: string,
): Promise<GenerationSummaryDTO | null> {
  const conv = getOwnedConversationRow(ownerSessionId, conversationId);
  if (!conv.provider_conversation_id) return null;
  const adapter = getFalAgentAdapter();
  if (!adapter.getGenerationSummary) return null;
  try {
    const summary = await adapter.getGenerationSummary(conv.provider_conversation_id);
    return {
      counts: summary.counts,
      costsNanoUsd: summary.costsNanoUsd,
      models: summary.models.map((m) => ({
        endpointId: m.endpointId,
        modality: m.modality,
        count: m.count,
        costNanoUsd: m.costNanoUsd,
        title: m.title,
      })),
      totalCount: summary.totalCount,
      totalCostNanoUsd: summary.totalCostNanoUsd,
      pricedRequestCount: summary.pricedRequestCount,
      unpricedRequestCount: summary.unpricedRequestCount,
    };
  } catch (err) {
    throw translateProviderError(err).appError;
  }
}

export function isResponseStillActive(snapshot: ResponseSnapshotDTO): boolean {
  return isActiveStatus(snapshot.status) && !snapshot.hasPendingSubmission;
}
