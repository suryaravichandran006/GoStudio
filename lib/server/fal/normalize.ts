import "server-only";
import type {
  AgentArtifact,
  AgentInputRequest,
  AgentMessage,
  AgentOperation,
  AgentResponseView,
} from "@fal-ai/client";
import type {
  ArtifactDTO,
  ArtifactFileDTO,
  NormalizedErrorDTO,
  OperationSummaryDTO,
  PendingInputDTO,
  ResponsePhase,
  ResponseSnapshotDTO,
  ResponseStatus,
} from "@/lib/shared/contracts";
import { safeExternalMediaUrl } from "@/lib/shared/validation";
import { sanitizeErrorText } from "../errors";

function mapStatus(raw: string): ResponseStatus {
  switch (raw) {
    case "queued":
    case "in_progress":
    case "completed":
    case "incomplete":
    case "failed":
    case "cancelled":
      return raw;
    default:
      return "unknown";
  }
}

function mapPhase(raw: string, status: ResponseStatus): ResponsePhase {
  if (raw === "queued") return "queued";
  if (raw === "running") return "running";
  if (raw === "waiting_for_input") return "waiting_for_input";
  if (raw === "cancelling") return "cancelling";
  if (raw === "finished") return "terminal";
  if (status === "completed" || status === "incomplete" || status === "failed" || status === "cancelled") {
    return "terminal";
  }
  return "unknown";
}

function pickPrimaryFile(files: ArtifactFileDTO[], kind: "image" | "video" | "other"): ArtifactFileDTO | null {
  if (files.length === 0) return null;
  const preferredRoles = ["primary", "output", "original", "video", "image", "preview"];
  for (const role of preferredRoles) {
    const match = files.find((f) => f.role.toLowerCase() === role);
    if (match) return match;
  }
  if (kind === "video") {
    const vid = files.find((f) => f.mimeType.startsWith("video/"));
    if (vid) return vid;
  }
  if (kind === "image") {
    const img = files.find((f) => f.mimeType.startsWith("image/") && !f.role.toLowerCase().includes("thumb"));
    if (img) return img;
  }
  return files[0] ?? null;
}

export function normalizeArtifactFiles(rawFiles: AgentArtifact["files"]): ArtifactFileDTO[] {
  if (!Array.isArray(rawFiles)) return [];
  const result: ArtifactFileDTO[] = [];
  for (const f of rawFiles) {
    const safeUrl = safeExternalMediaUrl(f?.url);
    if (!safeUrl || f.mime_type?.toLowerCase().includes("svg") || /\.svgz?$/i.test(new URL(safeUrl).pathname)) continue;
    result.push({
      role: typeof f.role === "string" ? f.role : "output",
      url: safeUrl,
      mimeType: typeof f.mime_type === "string" ? f.mime_type : "application/octet-stream",
      expiresAt: typeof f.url_expires_at === "string" ? f.url_expires_at : undefined,
    });
  }
  return result;
}

export function inferArtifactKind(artifact: AgentArtifact, files: ArtifactFileDTO[]): "image" | "video" | "other" {
  if (artifact.media_type === "image") return "image";
  if (artifact.media_type === "video") return "video";
  if (files.some((f) => f.mimeType.startsWith("video/"))) return "video";
  if (files.some((f) => f.mimeType.startsWith("image/"))) return "image";
  return "other";
}

export function normalizeArtifact(
  artifact: AgentArtifact,
  localId: string,
  localResponseId: string,
  createdAt: string,
  operationError?: string,
): ArtifactDTO {
  const files = normalizeArtifactFiles(artifact.files);
  const kind = inferArtifactKind(artifact, files);
  const primaryFile = pickPrimaryFile(files, kind);
  const metaTitle =
    artifact.metadata && typeof artifact.metadata.title === "string"
      ? artifact.metadata.title
      : artifact.metadata && typeof artifact.metadata.name === "string"
        ? artifact.metadata.name
        : undefined;

  return {
    localId,
    localResponseId,
    providerArtifactId: artifact.id,
    revision: typeof artifact.revision === "number" ? artifact.revision : undefined,
    kind,
    title: metaTitle,
    primaryFile,
    files,
    error: operationError ? sanitizeErrorText(operationError) : undefined,
    createdAt,
  };
}

export function normalizePendingInput(req: AgentInputRequest): PendingInputDTO | null {
  if (req.status !== "pending") return null;

  if (req.kind === "clarification") {
    return {
      inputId: req.id,
      kind: "question",
      prompt: req.prompt || undefined,
      questions: (req.questions ?? []).map((q) => ({
        id: q.id,
        prompt: q.text,
        allowMultiple: Boolean(q.multiple),
        allowFreeText: Boolean(q.allow_text),
        required: true,
        options: (q.options ?? []).map((opt) => ({
          id: opt.id,
          label: opt.label,
          description: opt.description,
        })),
      })),
    };
  }

  if (req.kind === "approval") {
    const accepted = Array.isArray(req.accepted_answers) ? req.accepted_answers : [];
    return {
      inputId: req.id,
      kind: "approval",
      prompt: req.prompt || undefined,
      questions: [],
      approval: {
        id: req.id,
        title: "Approval requested",
        description: req.prompt || "The agent asked for confirmation before continuing.",
        target: req.target?.item_id ? `Item ${req.target.item_id}` : undefined,
        allowApprove: accepted.includes("approve"),
        allowReject: accepted.includes("reject"),
      },
    };
  }

  return {
    inputId: (req as { id: string }).id,
    kind: "unknown",
    prompt: "The agent requested an unsupported input type.",
    questions: [],
    rawType: String((req as { kind?: unknown }).kind ?? "unknown"),
  };
}

function mapOperationStatus(raw: AgentOperation["status"]): OperationSummaryDTO["status"] {
  switch (raw) {
    case "queued":
      return "queued";
    case "in_progress":
      return "running";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    default:
      return "unknown";
  }
}

/**
 * Extracts readable assistant text from output items, handling both derived output_text
 * and unknown fal.block items via fallback_text.
 */
export function extractAssistantText(view: AgentResponseView): string {
  const fromGetter = typeof view.output_text === "string" ? view.output_text.trim() : "";
  if (fromGetter) return fromGetter;

  const parts: string[] = [];
  for (const item of view.output ?? []) {
    if (item.type === "message") {
      const msg = item as AgentMessage;
      for (const block of msg.content ?? []) {
        if (block.type === "output_text" && typeof block.text === "string" && block.text.trim()) {
          parts.push(block.text.trim());
        } else if (block.type === "fal.block" && typeof block.fallback_text === "string" && block.fallback_text.trim()) {
          parts.push(block.fallback_text.trim());
        }
      }
    }
  }
  return parts.join("\n\n");
}

export interface NormalizeResponseResult {
  snapshot: ResponseSnapshotDTO;
  rawArtifacts: Array<{ artifact: AgentArtifact; operationError?: string }>;
}

export function normalizeAgentResponse(params: {
  view: AgentResponseView;
  localResponseId: string;
  localConversationId: string;
  startedAt: string;
  existingArtifactIdMap: Map<string, string>;
  makeLocalArtifactId: () => string;
  observationState?: ResponseSnapshotDTO["observationState"];
}): NormalizeResponseResult {
  const { view, localResponseId, localConversationId, startedAt, existingArtifactIdMap, makeLocalArtifactId } = params;
  const nowIso = new Date().toISOString();

  const rawStatus = mapStatus(view.status);
  const rawPhase = mapPhase(view.fal?.phase ?? "", rawStatus);
  const hasPendingSubmission = Boolean(view.fal?.pending_submission);

  // Derive pending inputs cleanly from output items (never trust getter blindly if absent)
  const pendingInputItems: AgentInputRequest[] = Array.isArray(view.pending_inputs)
    ? view.pending_inputs
    : (view.output ?? []).filter((item): item is AgentInputRequest => item.type === "fal.input_request" && item.status === "pending");

  const pendingInputs: PendingInputDTO[] = [];
  const seenInputIds = new Set<string>();
  for (const req of pendingInputItems) {
    if (seenInputIds.has(req.id)) continue;
    const normalized = normalizePendingInput(req);
    if (normalized) {
      seenInputIds.add(req.id);
      pendingInputs.push(normalized);
    }
  }

  let effectiveStatus: ResponseStatus = rawStatus;
  if (rawPhase === "cancelling") {
    effectiveStatus = "cancelling";
  } else if (rawPhase === "waiting_for_input" && pendingInputs.length > 0) {
    effectiveStatus = "waiting_for_input";
  }

  // Operations & partial error mapping
  const operations: OperationSummaryDTO[] = [];
  const operationErrorByArtifactId = new Map<string, string>();
  const partialErrors: string[] = [];

  for (const item of view.output ?? []) {
    if (item.type === "fal.operation") {
      const op = item as AgentOperation;
      const opErr = op.error ? sanitizeErrorText(op.error.message || op.error.code) : undefined;
      if (opErr) {
        partialErrors.push(`${op.name || op.kind}: ${opErr}`);
        for (const aid of op.artifact_ids ?? []) {
          operationErrorByArtifactId.set(aid, opErr);
        }
      }
      operations.push({
        id: op.id,
        label: op.progress?.message?.trim() || op.name?.trim() || op.kind || "Working",
        status: mapOperationStatus(op.status),
        error: opErr,
      });
    }
  }

  // Artifacts (dedupe by provider artifact id)
  const rawArtifactItems: AgentArtifact[] = Array.isArray(view.artifacts)
    ? view.artifacts
    : (view.output ?? []).filter((item): item is AgentArtifact => item.type === "fal.artifact");

  const rawArtifacts: Array<{ artifact: AgentArtifact; operationError?: string }> = [];
  const artifacts: ArtifactDTO[] = [];
  const seenArtifactIds = new Set<string>();

  for (const art of rawArtifactItems) {
    if (seenArtifactIds.has(art.id)) continue;
    seenArtifactIds.add(art.id);
    const opError = operationErrorByArtifactId.get(art.id);
    rawArtifacts.push({ artifact: art, operationError: opError });
    const localId = existingArtifactIdMap.get(art.id) ?? makeLocalArtifactId();
    artifacts.push(normalizeArtifact(art, localId, localResponseId, nowIso, opError));
  }

  let error: NormalizedErrorDTO | null = null;
  if (view.error) {
    error = {
      code: view.error.code || "AGENT_ERROR",
      message: sanitizeErrorText(view.error.message, "The generation could not be completed."),
      recoverable: false,
      retryable: true,
    };
  } else if (hasPendingSubmission && view.fal.pending_submission) {
    error = {
      code: "PENDING_SUBMISSION",
      message: sanitizeErrorText(
        view.fal.pending_submission.error?.message,
        "Your answer was saved, but resuming the task needs a retry.",
      ),
      recoverable: true,
      retryable: false,
    };
  }

  const isTerminal =
    effectiveStatus === "completed" ||
    effectiveStatus === "incomplete" ||
    effectiveStatus === "failed" ||
    effectiveStatus === "cancelled";

  const observationState = hasPendingSubmission
    ? "pending_submission"
    : params.observationState ?? (isTerminal ? "idle" : "live");

  const snapshot: ResponseSnapshotDTO = {
    localId: localResponseId,
    conversationId: localConversationId,
    providerResponseId: view.id,
    providerConversationId: view.fal?.conversation_id ?? null,
    status: effectiveStatus,
    phase: rawPhase,
    sequence: typeof view.fal?.sequence_number === "number" ? view.fal.sequence_number : 0,
    outputText: extractAssistantText(view),
    operations,
    pendingInputs,
    artifacts,
    error,
    partialErrors,
    observationState,
    startedAt,
    updatedAt: nowIso,
    completedAt: isTerminal ? nowIso : null,
    canCancel: !isTerminal && effectiveStatus !== "cancelling",
    canRecover: hasPendingSubmission || observationState === "interrupted",
    hasPendingSubmission,
  };

  return { snapshot, rawArtifacts };
}
