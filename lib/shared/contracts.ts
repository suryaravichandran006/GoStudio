export type ResponseStatus =
  | "starting"
  | "queued"
  | "in_progress"
  | "waiting_for_input"
  | "cancelling"
  | "completed"
  | "incomplete"
  | "failed"
  | "cancelled"
  | "unknown";

export type ResponsePhase =
  | "starting"
  | "queued"
  | "running"
  | "waiting_for_input"
  | "cancelling"
  | "terminal"
  | "unknown";

export type ObservationState =
  | "idle"
  | "live"
  | "reconnecting"
  | "interrupted"
  | "pending_submission"
  | "stopped"
  | "expired"
  | "error";

export interface ArtifactFileDTO {
  role: string;
  url: string;
  mimeType: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  bytes?: number;
  expiresAt?: string;
  filename?: string;
}

export interface ArtifactDTO {
  localId: string;
  localResponseId: string;
  providerArtifactId: string;
  revision?: number;
  kind: "image" | "video" | "other";
  title?: string;
  primaryFile: ArtifactFileDTO | null;
  files: ArtifactFileDTO[];
  error?: string;
  createdAt: string;
}

export interface PendingQuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface PendingQuestionItem {
  id: string;
  prompt: string;
  allowMultiple: boolean;
  allowFreeText: boolean;
  required: boolean;
  options: PendingQuestionOption[];
}

export interface PendingApprovalItem {
  id: string;
  title: string;
  description?: string;
  target?: string;
  costNote?: string;
  allowApprove: boolean;
  allowReject: boolean;
}

export interface PendingInputDTO {
  inputId: string;
  kind: "question" | "approval" | "unknown";
  prompt?: string;
  questions: PendingQuestionItem[];
  approval?: PendingApprovalItem;
  rawType?: string;
}

export interface OperationSummaryDTO {
  id: string;
  label: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "unknown";
  error?: string;
}

export interface NormalizedErrorDTO {
  code: string;
  message: string;
  recoverable: boolean;
  retryable: boolean;
}

export interface ResponseSnapshotDTO {
  localId: string;
  conversationId: string;
  providerResponseId: string | null;
  providerConversationId: string | null;
  status: ResponseStatus;
  phase: ResponsePhase;
  sequence: number;
  outputText: string;
  operations: OperationSummaryDTO[];
  pendingInputs: PendingInputDTO[];
  artifacts: ArtifactDTO[];
  error: NormalizedErrorDTO | null;
  partialErrors: string[];
  observationState: ObservationState;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  canCancel: boolean;
  canRecover: boolean;
  hasPendingSubmission: boolean;
}

export type AttachmentKind = "upload" | "url" | "artifact";

export interface MessageAttachmentDTO {
  id: string;
  kind: AttachmentKind;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  previewUrl?: string;
  sourceArtifactId?: string;
  referenceUrl?: string;
}

export interface MessageDTO {
  localId: string;
  conversationId: string;
  role: "user" | "assistant";
  text: string;
  localResponseId: string | null;
  attachments: MessageAttachmentDTO[];
  createdAt: string;
}

export interface ConversationSummaryDTO {
  localId: string;
  title: string;
  hasActiveResponse: boolean;
  activeStatus: ResponseStatus | null;
  thumbnailUrl?: string | null;
  artifactCount?: number;
  updatedAt: string;
  createdAt: string;
}

export type CreativeIntent = "auto" | "image" | "video";

export interface RecipeDTO {
  localId: string;
  name: string;
  prompt: string;
  intent: CreativeIntent;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryArtifactDTO extends ArtifactDTO {
  conversationId: string;
  conversationTitle: string;
  promptHint?: string;
}

export interface ConversationDetailDTO {
  localId: string;
  title: string;
  providerConversationLinked: boolean;
  messages: MessageDTO[];
  responses: ResponseSnapshotDTO[];
  artifacts: ArtifactDTO[];
  activeResponseId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionStatusDTO {
  authenticated: boolean;
  configured: boolean;
  requiresAccessCode: boolean;
  accessGranted: boolean;
  videoStarterEnabled: boolean;
  limits: {
    maxPromptChars: number;
    maxAttachments: number;
    maxUploadBytes: number;
    sessionDailyStartLimit: number;
    sessionStartsUsed: number;
    globalDailyStartLimit: number;
    globalStartsUsed: number;
  };
}

export interface UploadedReferenceDTO {
  localId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
  createdAt: string;
}

export interface ApiErrorDTO {
  code: string;
  message: string;
  correlationId: string;
  retryable: boolean;
  recoverable: boolean;
}

export type StreamEventPayload =
  | { type: "snapshot"; data: ResponseSnapshotDTO }
  | { type: "observation_error"; data: ApiErrorDTO & { responseId: string } }
  | { type: "heartbeat"; data: { ts: string } }
  | { type: "end"; data: { responseId: string; reason: "terminal" | "waiting_for_input" | "expired" | "closed" } };

export interface QuestionAnswerPayload {
  kind: "question";
  inputId: string;
  answers: Array<{
    questionId: string;
    selectedOptionIds: string[];
    freeText?: string;
  }>;
}

export interface ApprovalAnswerPayload {
  kind: "approval";
  inputId: string;
  decision: "approve" | "reject";
  reason?: string;
}

export type AnswerInputPayload = QuestionAnswerPayload | ApprovalAnswerPayload;
