import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { isTerminalStatus } from "@/lib/shared/presentation";
import { encodeSseEvent } from "@/lib/shared/sse";
import { uuidSchema } from "@/lib/shared/validation";
import { AppError, makeCorrelationId, toApiErrorPayload, toApiErrorResponse } from "@/lib/server/errors";
import { getFalAgentAdapter, translateProviderError } from "@/lib/server/fal/adapter";
import { normalizeAgentResponse } from "@/lib/server/fal/normalize";
import {
  getExistingArtifactIdMap,
  getOwnedResponseRow,
  getResponseSnapshotDto,
  persistNormalizedSnapshot,
  setResponseObservationState,
} from "@/lib/server/repositories";
import { requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = requireSession(req);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "RESPONSE_NOT_FOUND", message: "Generation not found." });
    }
    const { response } = getOwnedResponseRow(session.id, id);
    const initialSnapshot = getResponseSnapshotDto(id)!;

    const encoder = new TextEncoder();
    const abortController = new AbortController();

    const onClientAbort = () => {
      abortController.abort();
    };
    req.signal.addEventListener("abort", onClientAbort, { once: true });

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const safeEnqueue = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closed = true;
          }
        };
        const safeClose = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        const heartbeat = setInterval(() => {
          safeEnqueue(encodeSseEvent({ type: "heartbeat", data: { ts: new Date().toISOString() } }));
        }, 15_000);

        try {
          safeEnqueue(encodeSseEvent({ type: "snapshot", data: initialSnapshot }));

          if (isTerminalStatus(initialSnapshot.status)) {
            safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "terminal" } }));
            return;
          }
          if (initialSnapshot.status === "waiting_for_input" || initialSnapshot.hasPendingSubmission) {
            safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "waiting_for_input" } }));
            return;
          }
          if (!response.provider_response_id) {
            safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "closed" } }));
            return;
          }

          setResponseObservationState(id, "live");
          const adapter = getFalAgentAdapter();
          const providerStream = adapter.streamResponse(response.provider_response_id, {
            signal: abortController.signal,
            timeoutMs: 240_000,
            maxReconnects: 3,
            reconnectDelayMs: 1_500,
          });

          for await (const view of providerStream) {
            if (abortController.signal.aborted || closed) break;
            const normalized = normalizeAgentResponse({
              view,
              localResponseId: id,
              localConversationId: response.conversation_id,
              startedAt: response.started_at,
              existingArtifactIdMap: getExistingArtifactIdMap(id),
              makeLocalArtifactId: () => crypto.randomUUID(),
              observationState: "live",
            });
            const persisted = persistNormalizedSnapshot(session.id, normalized.snapshot);
            safeEnqueue(encodeSseEvent({ type: "snapshot", data: persisted }));

            if (isTerminalStatus(persisted.status)) {
              setResponseObservationState(id, "idle");
              safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "terminal" } }));
              return;
            }
            if (persisted.status === "waiting_for_input" || persisted.hasPendingSubmission) {
              if (!persisted.hasPendingSubmission) setResponseObservationState(id, "idle");
              safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "waiting_for_input" } }));
              return;
            }
          }

          if (!abortController.signal.aborted) {
            safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "closed" } }));
          }
        } catch (err) {
          if (abortController.signal.aborted) {
            return;
          }
          const translated = translateProviderError(err);
          if (translated.statusCode === 404) {
            setResponseObservationState(id, "expired", {
              code: "PROVIDER_NOT_FOUND",
              message: "This generation is no longer available from the provider.",
              recoverable: false,
              retryable: false,
            });
            safeEnqueue(encodeSseEvent({ type: "snapshot", data: getResponseSnapshotDto(id)! }));
            safeEnqueue(encodeSseEvent({ type: "end", data: { responseId: id, reason: "expired" } }));
            return;
          }
          setResponseObservationState(id, "interrupted");
          const { body } = toApiErrorPayload(translated.appError, makeCorrelationId());
          safeEnqueue(encodeSseEvent({ type: "observation_error", data: { ...body, responseId: id } }));
        } finally {
          clearInterval(heartbeat);
          req.signal.removeEventListener("abort", onClientAbort);
          safeClose();
        }
      },
      cancel() {
        abortController.abort();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "private, no-store, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
