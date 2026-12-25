import { describe, expect, it } from "vitest";
import type { AgentResponseView } from "@fal-ai/client";
import { normalizeAgentResponse } from "@/lib/server/fal/normalize";
import { decodeStreamEvent, encodeSseEvent, SseFrameParser } from "@/lib/shared/sse";

describe("SSE parser", () => {
  it("handles fragmented chunks, multiple frames, and malformed payloads safely", () => {
    const parser = new SseFrameParser();
    const raw1 = encodeSseEvent({ type: "heartbeat", data: { ts: "2026-12-25T00:00:00Z" } });
    const raw2 = encodeSseEvent({
      type: "end",
      data: { responseId: "resp-1", reason: "terminal" },
    });
    const combined = raw1 + raw2;

    const partA = combined.slice(0, 17);
    const partB = combined.slice(17, 55);
    const partC = combined.slice(55);

    const events = [
      ...parser.push(partA),
      ...parser.push(partB),
      ...parser.push(partC),
      ...parser.flush(),
    ].map(decodeStreamEvent);

    expect(events).toEqual([
      { type: "heartbeat", data: { ts: "2026-12-25T00:00:00Z" } },
      { type: "end", data: { responseId: "resp-1", reason: "terminal" } },
    ]);

    expect(decodeStreamEvent({ event: "unknown_event", data: "{}" })).toBeNull();
    expect(decodeStreamEvent({ event: "heartbeat", data: "{not-json" })).toBeNull();
  });
});

describe("normalizeAgentResponse", () => {
  it("materializes output_text, unknown fal.block fallback, artifacts, and partial errors without duplication", () => {
    const view: AgentResponseView = {
      id: "resp_provider_1",
      status: "completed",
      error: null,
      usage: null,
      fal: {
        conversation_id: "conv_provider_1",
        phase: "finished",
        sequence_number: 7,
        pending_input_ids: [],
        final_artifact_ids: ["art_1"],
      },
      output: [
        {
          id: "msg_1",
          type: "message",
          role: "assistant",
          status: "completed",
          content: [
            { type: "output_text", text: "Here is your studio shot.", annotations: [] },
            {
              type: "fal.block",
              id: "blk_1",
              kind: "future_widget",
              revision: 1,
              fallback_text: "Fallback summary text.",
              data: {},
            },
          ],
        },
        {
          id: "op_1",
          type: "fal.operation",
          kind: "generate_image",
          name: "Generate image",
          status: "completed",
          artifact_ids: ["art_1"],
          error: null,
        },
        {
          id: "op_2",
          type: "fal.operation",
          kind: "upscale",
          name: "Upscale variant",
          status: "failed",
          artifact_ids: [],
          error: { code: "TIMEOUT", message: "Timed out" },
        },
        {
          id: "art_1",
          type: "fal.artifact",
          kind: "media",
          media_type: "image",
          revision: 1,
          files: [
            { role: "thumbnail", url: "https://cdn.example.com/thumb.webp", mime_type: "image/webp" },
            { role: "primary", url: "https://cdn.example.com/full.png", mime_type: "image/png" },
          ],
        },
      ],
      output_text: "",
      artifacts: [],
      final_artifacts: [],
      pending_inputs: [],
    };
    // Simulate JSON-deserialized view where getters aren't populated
    const { snapshot } = normalizeAgentResponse({
      view: { ...view, output_text: "", artifacts: undefined as unknown as [], pending_inputs: undefined as unknown as [] },
      localResponseId: "local-resp-1",
      localConversationId: "local-conv-1",
      startedAt: "2026-12-25T00:00:00Z",
      existingArtifactIdMap: new Map(),
      makeLocalArtifactId: () => "local-art-1",
    });

    expect(snapshot.outputText).toBe("Here is your studio shot.\n\nFallback summary text.");
    expect(snapshot.artifacts).toHaveLength(1);
    expect(snapshot.artifacts[0]?.primaryFile?.url).toBe("https://cdn.example.com/full.png");
    expect(snapshot.partialErrors).toEqual(["Upscale variant: Timed out"]);
    expect(snapshot.status).toBe("completed");
    expect(snapshot.phase).toBe("terminal");
  });

  it("maps clarification and approval input requests accurately", () => {
    const view: AgentResponseView = {
      id: "resp_provider_2",
      status: "in_progress",
      error: null,
      usage: null,
      fal: {
        conversation_id: "conv_provider_1",
        phase: "waiting_for_input",
        sequence_number: 3,
        pending_input_ids: ["in_q", "in_a"],
        final_artifact_ids: [],
      },
      output: [
        {
          id: "in_q",
          type: "fal.input_request",
          status: "pending",
          kind: "clarification",
          prompt: "Choose the aspect ratio.",
          questions: [
            {
              id: "q1",
              text: "Aspect ratio",
              multiple: false,
              allow_text: false,
              options: [
                { id: "1:1", label: "Square (1:1)" },
                { id: "16:9", label: "Landscape (16:9)" },
              ],
            },
          ],
        },
        {
          id: "in_a",
          type: "fal.input_request",
          status: "pending",
          kind: "approval",
          prompt: "Approve generating a 5s video?",
          target: { item_id: "step_2", revision: 1 },
          accepted_answers: ["approve", "reject"],
        },
      ],
      output_text: "",
      artifacts: [],
      final_artifacts: [],
      pending_inputs: [],
    };
    const { snapshot } = normalizeAgentResponse({
      view: { ...view, pending_inputs: undefined as unknown as [] },
      localResponseId: "local-resp-2",
      localConversationId: "local-conv-1",
      startedAt: "2026-12-25T00:00:00Z",
      existingArtifactIdMap: new Map(),
      makeLocalArtifactId: () => "local-art-2",
    });

    expect(snapshot.status).toBe("waiting_for_input");
    expect(snapshot.pendingInputs).toHaveLength(2);
    expect(snapshot.pendingInputs[0]?.kind).toBe("question");
    expect(snapshot.pendingInputs[0]?.questions[0]?.options).toHaveLength(2);
    expect(snapshot.pendingInputs[1]?.kind).toBe("approval");
    expect(snapshot.pendingInputs[1]?.approval?.allowReject).toBe(true);
  });
});
