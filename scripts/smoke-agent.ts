/**
 * Explicit opt-in live smoke test for the fal Agent SDK (@fal-ai/client@1.11.0-alpha.4).
 * Refuses to run unless RUN_LIVE_SMOKE=1 AND FAL_KEY are both explicitly set.
 * Never logs FAL_KEY or full signed media URLs.
 *
 * Usage:
 *   RUN_LIVE_SMOKE=1 npm run smoke:agent
 */
import { AgentProtocolError, AgentRequestError, createFalClient } from "@fal-ai/client";

function redactId(id: string | undefined): string {
  if (!id) return "none";
  if (id.length <= 10) return "***";
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

async function main() {
  if (process.env.RUN_LIVE_SMOKE !== "1") {
    console.error("Refusing to run paid smoke test without RUN_LIVE_SMOKE=1.");
    process.exit(1);
  }
  const falKey = process.env.FAL_KEY?.trim();
  if (!falKey) {
    console.error("Missing FAL_KEY environment variable. Set a restricted Agent-permission key.");
    process.exit(1);
  }

  const prompt =
    process.env.SMOKE_PROMPT?.trim() ||
    "Create a single studio product photograph of a handmade blue ceramic mug on a neutral sand-colored backdrop.";

  const client = createFalClient({ credentials: falKey });
  const startedAt = Date.now();
  const idempotencyKey = `frame_smoke_${crypto.randomUUID()}`;

  console.log("[smoke] Node:", process.version);
  console.log("[smoke] Submitting single text-to-image task via agent.responses.create...");

  try {
    const created = await client.agent.responses.create({ input: prompt }, { idempotencyKey, timeoutMs: 30_000 });
    console.log("[smoke] Accepted:", {
      responseId: redactId(created.id),
      conversationId: redactId(created.fal.conversation_id),
      status: created.status,
      phase: created.fal.phase,
      sequence: created.fal.sequence_number,
    });

    const final = await client.agent.responses.wait(created.id, {
      timeoutMs: 180_000,
      pollIntervalMs: 2_000,
    });

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    const artifactsSummary = final.artifacts.map((a) => ({
      id: redactId(a.id),
      kind: a.kind,
      mediaType: a.media_type ?? "unknown",
      files: (a.files ?? []).map((f) => ({
        role: f.role,
        mimeType: f.mime_type,
        hasUrl: Boolean(f.url),
        expiresAt: f.url_expires_at ?? null,
      })),
    }));

    console.log("[smoke] Finished:", {
      elapsedSec,
      status: final.status,
      phase: final.fal.phase,
      sequence: final.fal.sequence_number,
      hasText: final.output_text.trim().length > 0,
      pendingInputs: final.pending_inputs.length,
      artifacts: artifactsSummary,
      error: final.error ? { code: final.error.code } : null,
      costSettledUsd: final.usage?.cost?.settled ?? null,
    });
    if (final.status !== "completed" || !final.artifacts.some(a => a.media_type === "image" && a.files?.some(f => f.url))) {
      console.error("[smoke] No completed image response. Inspect the status before considering another paid run.");
      process.exitCode = 1;
    }
  } catch (err) {
    if (err instanceof AgentRequestError) {
      console.error("[smoke] AgentRequestError:", {
        status: err.status ?? null,
        responseId: redactId(err.responseId),

      });
    } else if (err instanceof AgentProtocolError) {
      console.error("[smoke] Unexpected Agent protocol response.");
    } else {
      console.error("[smoke] Unexpected error. Check account access and connectivity.");
    }
    process.exit(1);
  }
}

void main();
