import type {
  AnswerInputPayload,
  ApiErrorDTO,
  ArtifactDTO,
  ConversationDetailDTO,
  ConversationSummaryDTO,
  CreativeIntent,
  LibraryArtifactDTO,
  RecipeDTO,
  ResponseSnapshotDTO,
  SessionStatusDTO,
  StreamEventPayload,
  UploadedReferenceDTO,
} from "@/lib/shared/contracts";
import { decodeStreamEvent, SseFrameParser } from "@/lib/shared/sse";

export class ClientApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly recoverable: boolean;
  readonly correlationId?: string;

  constructor(status: number, dto: Partial<ApiErrorDTO>, fallbackMessage: string) {
    super(dto.message || fallbackMessage);
    this.name = "ClientApiError";
    this.status = status;
    this.code = dto.code || "REQUEST_FAILED";
    this.retryable = Boolean(dto.retryable);
    this.recoverable = Boolean(dto.recoverable);
    this.correlationId = dto.correlationId;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init?.body instanceof FormData ? {} : init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ClientApiError(
      0,
      {
        code: "NETWORK_ERROR",
        message: "Couldn't reach the server. Check your connection and try again.",
        retryable: true,
        recoverable: true,
      },
      "Couldn't reach the server.",
    );
  }

  let payload: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    const errDto = (payload && typeof payload === "object" ? payload : {}) as Partial<ApiErrorDTO>;
    throw new ClientApiError(res.status, errDto, "The request could not be completed.");
  }

  return payload as T;
}

export async function ensureSession(accessCode?: string): Promise<SessionStatusDTO> {
  return requestJson<SessionStatusDTO>("/api/session", {
    method: "POST",
    body: JSON.stringify(accessCode ? { accessCode } : {}),
  });
}

export async function fetchSession(): Promise<SessionStatusDTO> {
  return requestJson<SessionStatusDTO>("/api/session", { cache: "no-store" });
}

export async function listConversations(): Promise<ConversationSummaryDTO[]> {
  const res = await requestJson<{ conversations: ConversationSummaryDTO[] }>("/api/conversations", {
    cache: "no-store",
  });
  return res.conversations;
}

export async function createConversation(title?: string): Promise<ConversationSummaryDTO> {
  const res = await requestJson<{ conversation: ConversationSummaryDTO }>("/api/conversations", {
    method: "POST",
    body: JSON.stringify(title ? { title } : {}),
  });
  return res.conversation;
}

export async function fetchConversation(id: string): Promise<ConversationDetailDTO> {
  const res = await requestJson<{ conversation: ConversationDetailDTO }>(`/api/conversations/${id}`, {
    cache: "no-store",
  });
  return res.conversation;
}

export async function updateConversation(
  id: string,
  patch: { title?: string; archived?: boolean },
): Promise<{ localId: string; title: string; archived: boolean; updatedAt: string }> {
  const res = await requestJson<{
    conversation: { localId: string; title: string; archived: boolean; updatedAt: string };
  }>(`/api/conversations/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return res.conversation;
}

export async function sendMessage(
  conversationId: string,
  payload: {
    commandId: string;
    text: string;
    attachments: Array<
      | { kind: "upload"; uploadId: string }
      | { kind: "url"; url: string; label?: string }
      | { kind: "artifact"; artifactId: string }
    >;
  },
): Promise<{ conversationId: string; localResponseId: string; snapshot: ResponseSnapshotDTO; replayed: boolean }> {
  return requestJson(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function retrieveResponse(responseId: string, refresh = true, signal?: AbortSignal): Promise<ResponseSnapshotDTO> {
  const res = await requestJson<{ response: ResponseSnapshotDTO }>(
    `/api/responses/${responseId}?refresh=${refresh ? "true" : "false"}`,
    { cache: "no-store", signal },
  );
  return res.response;
}

export async function answerResponseInput(
  responseId: string,
  payload: { commandId: string; answer: AnswerInputPayload },
): Promise<ResponseSnapshotDTO> {
  const res = await requestJson<{ response: ResponseSnapshotDTO }>(`/api/responses/${responseId}/answer`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.response;
}

export async function cancelResponse(responseId: string): Promise<ResponseSnapshotDTO> {
  const res = await requestJson<{ response: ResponseSnapshotDTO }>(`/api/responses/${responseId}/cancel`, {
    method: "POST",
  });
  return res.response;
}

export async function recoverResponse(responseId: string): Promise<ResponseSnapshotDTO> {
  const res = await requestJson<{ response: ResponseSnapshotDTO }>(`/api/responses/${responseId}/recover`, {
    method: "POST",
  });
  return res.response;
}

export async function refreshArtifact(artifactId: string): Promise<ArtifactDTO> {
  const res = await requestJson<{ artifact: ArtifactDTO }>(`/api/artifacts/${artifactId}`, {
    cache: "no-store",
  });
  return res.artifact;
}

export async function uploadReferenceImage(file: File): Promise<UploadedReferenceDTO> {
  const form = new FormData();
  form.append("file", file);
  const res = await requestJson<{ upload: UploadedReferenceDTO }>("/api/uploads", {
    method: "POST",
    body: form,
  });
  return res.upload;
}

export async function listLibraryArtifacts(): Promise<LibraryArtifactDTO[]> {
  const res = await requestJson<{ artifacts: LibraryArtifactDTO[] }>("/api/artifacts", {
    cache: "no-store",
  });
  return res.artifacts;
}

export async function listRecipes(): Promise<RecipeDTO[]> {
  const res = await requestJson<{ recipes: RecipeDTO[] }>("/api/recipes", {
    cache: "no-store",
  });
  return res.recipes;
}

export async function createRecipe(input: {
  name: string;
  prompt: string;
  intent: CreativeIntent;
}): Promise<RecipeDTO> {
  const res = await requestJson<{ recipe: RecipeDTO }>("/api/recipes", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.recipe;
}

export async function updateRecipe(
  id: string,
  patch: { name?: string; prompt?: string; intent?: CreativeIntent },
): Promise<RecipeDTO> {
  const res = await requestJson<{ recipe: RecipeDTO }>(`/api/recipes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return res.recipe;
}

export async function deleteRecipe(id: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(`/api/recipes/${id}`, {
    method: "DELETE",
  });
}

/**
 * Observes an existing owned response via fetch-based SSE.
 * Handles UTF-8 decoding and fragmented chunk boundaries via SseFrameParser.
 */
export async function observeResponseStream(
  responseId: string,
  signal: AbortSignal,
  onEvent: (event: StreamEventPayload) => void,
): Promise<void> {
  const res = await fetch(`/api/responses/${responseId}/stream`, {
    method: "GET",
    credentials: "same-origin",
    headers: { Accept: "text/event-stream" },
    cache: "no-store",
    signal,
  });

  if (!res.ok || !res.body) {
    throw new ClientApiError(
      res.status,
      { code: "STREAM_OPEN_FAILED", message: "Could not reconnect to the live status stream.", retryable: true, recoverable: true },
      "Could not open live stream.",
    );
  }

  let ended = false;
  function dispatch(event: StreamEventPayload | null) {
    if (!event) return;
    if (event.type === "end" && event.data.reason !== "closed") ended = true;
    onEvent(event);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const parser = new SseFrameParser();

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const frame of parser.push(chunk)) {
        const event = decodeStreamEvent(frame);
        dispatch(event);
      }
    }
    const tail = decoder.decode();
    if (tail) {
      for (const frame of parser.push(tail)) {
        const event = decodeStreamEvent(frame);
        dispatch(event);
      }
    }
    for (const frame of parser.flush()) {
      const event = decodeStreamEvent(frame);
      dispatch(event);
    }
    if (!ended && !signal.aborted) throw new Error("Observation interrupted");
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
