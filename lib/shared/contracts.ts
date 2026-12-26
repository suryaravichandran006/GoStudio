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

export type ArtifactKind = "image" | "video" | "audio" | "3d" | "other";

export interface ArtifactDTO {
  localId: string;
  localResponseId: string;
  providerArtifactId: string;
  revision?: number;
  kind: ArtifactKind;
  title?: string;
  primaryFile: ArtifactFileDTO | null;
  files: ArtifactFileDTO[];
  error?: string;
  isFinal?: boolean;
  createdAt: string;
}

export interface PlanStepDTO {
  id: string;
  label: string;
  detail?: string;
  endpointId?: string | null;
  modelPinned: boolean;
  requiresApproval: boolean;
}

export interface PlanBlockDTO {
  id: string;
  revision: number;
  title?: string;
  steps: PlanStepDTO[];
  fallbackText?: string;
}

export interface GenerationSettingsDTO {
  model?: string | null;
  aspectRatio?: "1:1" | "16:9" | "9:16" | "4:3" | "3:4" | "3:2" | "2:3" | "21:9" | null;
  resolution?: "720p" | "1080p" | "2K" | "4K" | null;
  duration?: number | null;
  generateAudio?: boolean | null;
  reviewBeforeGenerating?: boolean | null;
  skills?: string[];
}

export interface AgentModelOptionDTO {
  id: string;
  label: string;
  tag?: "recommended" | "experimental";
}

export interface AccountDTO {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface GenerationSummaryDTO {
  counts: { image: number; video: number; audio: number; model3d: number };
  costsNanoUsd: { image: number; video: number; audio: number; model3d: number };
  models: Array<{
    endpointId: string;
    modality: "image" | "video" | "audio" | "model3d" | null;
    count: number;
    costNanoUsd: number;
    title: string | null;
  }>;
  totalCount: number;
  totalCostNanoUsd: number;
  pricedRequestCount: number;
  unpricedRequestCount: number;
}

export interface ShareCommentDTO {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ShareLinkDTO {
  token: string;
  url: string;
  createdAt: string;
  commentCount: number;
}

export interface SharedConversationDTO {
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    role: "user" | "assistant";
    text: string;
    localResponseId: string | null;
    createdAt: string;
  }>;
  artifacts: Array<{
    id: string;
    localResponseId: string;
    kind: ArtifactKind;
    title?: string;
    isFinal?: boolean;
    primaryFile: ArtifactFileDTO | null;
    createdAt: string;
  }>;
  comments: ShareCommentDTO[];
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
  plans?: PlanBlockDTO[];
  finalArtifactIds?: string[];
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

export type CreativeIntent = "auto" | "image" | "video" | "audio" | "3d";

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
  account: AccountDTO | null;
  limits: {
    maxPromptChars: number;
    maxAttachments: number;
    maxUploadBytes: number;
    maxVideoUploadBytes: number;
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
