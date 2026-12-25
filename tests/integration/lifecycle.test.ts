import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentRequestError, type AgentArtifact, type AgentInputRequest, type AgentRequest, type AgentResponseView } from "@fal-ai/client";
import { getQuotaUsage } from "@/lib/server/quota";
import { getDb, openDatabase, resetDbCacheForTests, setDbForTests } from "@/lib/server/db";
import { sanitizeErrorText } from "@/lib/server/errors";
import { setFalAgentAdapterForTests, type FalAgentAdapter } from "@/lib/server/fal/adapter";
import {
  answerPendingInputCommand,
  cancelResponseCommand,
  recoverResponseCommand,
  refreshArtifactCommand,
  sendMessageCommand,
  uploadReferenceImageCommand,
} from "@/lib/server/commands";
import {
  createConversation,
  getOwnedConversationDetail,
  getOwnedResponseRow,
  listOwnedConversations,
  persistNormalizedSnapshot,
} from "@/lib/server/repositories";
import { createSessionRecord } from "@/lib/server/session";

function makeView(overrides: Partial<AgentResponseView> & { id: string; conversationId?: string }): AgentResponseView {
  const output = overrides.output ?? [];
  return {
    id: overrides.id,
    status: overrides.status ?? "in_progress",
    output,
    error: overrides.error ?? null,
    usage: overrides.usage ?? null,
    fal: overrides.fal ?? {
      conversation_id: overrides.conversationId ?? "prov-conv-1",
      phase: "running",
      sequence_number: 1,
      pending_input_ids: [],
      final_artifact_ids: [],
    },
    get output_text() {
      return output
        .filter((i) => i.type === "message")
        .flatMap((m) => (m.type === "message" ? m.content : []))
        .filter((c) => c.type === "output_text")
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("\n\n");
    },
    get artifacts() {
      return output.filter((i): i is AgentArtifact => i.type === "fal.artifact");
    },
    get final_artifacts() {
      return [];
    },
    get pending_inputs() {
      return output.filter((i): i is AgentInputRequest => i.type === "fal.input_request" && i.status === "pending");
    },
  };
}

describe("FRAME command lifecycle integration", () => {
  let tmpDir: string;
  let dbPath: string;
  let createCalls: Array<{ request: AgentRequest; idempotencyKey?: string }>;
  let answerCalls: Array<{ responseId: string; idempotencyKey?: string; input: unknown }>;
  let cancelCalls: string[];
  let uploadCalls: number;
  let adapterMock: FalAgentAdapter;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-test-"));
    dbPath = path.join(tmpDir, "frame.db");
    process.env.DATABASE_PATH = dbPath;
    process.env.FAL_KEY = "fal_test_canary_secret_value_99999";
    process.env.SESSION_SECRET = "test-session-secret";
    process.env.SESSION_DAILY_START_LIMIT = "3";
    process.env.GLOBAL_DAILY_START_LIMIT = "5";
    process.env.MAX_ACTIVE_GENERATIONS = "2";

    resetDbCacheForTests();
    const db = openDatabase(dbPath);
    setDbForTests(db, dbPath);

    createCalls = [];
    answerCalls = [];
    cancelCalls = [];
    uploadCalls = 0;

    adapterMock = {
      createResponse: vi.fn(async (request, options) => {
        createCalls.push({ request, idempotencyKey: options?.idempotencyKey });
        return makeView({
          id: `prov-resp-${createCalls.length}`,
          conversationId: request.conversation ?? "prov-conv-1",
          status: "completed",
          fal: {
            conversation_id: request.conversation ?? "prov-conv-1",
            phase: "finished",
            sequence_number: 2,
            pending_input_ids: [],
            final_artifact_ids: [`prov-art-${createCalls.length}`],
          },
          output: [
            {
              id: `msg-${createCalls.length}`,
              type: "message",
              role: "assistant",
              status: "completed",
              content: [{ type: "output_text", text: "Created your ceramic mug.", annotations: [] }],
            },
            {
              id: `prov-art-${createCalls.length}`,
              type: "fal.artifact",
              kind: "media",
              media_type: "image",
              revision: 1,
              files: [{ role: "primary", url: "https://cdn.example.com/mug.png", mime_type: "image/png" }],
            },
          ],
        });
      }),
      retrieveResponse: vi.fn(async (responseId) =>
        makeView({ id: responseId, status: "completed", fal: { conversation_id: "prov-conv-1", phase: "finished", sequence_number: 5, pending_input_ids: [], final_artifact_ids: [] } }),
      ),
      async *streamResponse() {
        // default empty stream
      },
      answerResponse: vi.fn(async (responseId, input, options) => {
        answerCalls.push({ responseId, idempotencyKey: options?.idempotencyKey, input });
        return makeView({
          id: responseId,
          status: "in_progress",
          fal: { conversation_id: "prov-conv-1", phase: "running", sequence_number: 4, pending_input_ids: [], final_artifact_ids: [] },
        });
      }),
      cancelResponse: vi.fn(async (responseId) => {
        cancelCalls.push(responseId);
        return makeView({
          id: responseId,
          status: "in_progress",
          fal: { conversation_id: "prov-conv-1", phase: "cancelling", sequence_number: 6, pending_input_ids: [], final_artifact_ids: [] },
        });
      }),
      retrieveArtifact: vi.fn(async (artifactId: string): Promise<AgentArtifact> => ({
        id: artifactId,
        type: "fal.artifact",
        kind: "media",
        media_type: "image",
        revision: 1,
        files: [{ role: "primary", url: "https://cdn.example.com/refreshed.png", mime_type: "image/png" }],
      })),
      uploadFile: vi.fn(async () => {
        uploadCalls += 1;
        return "https://storage.example.com/uploaded.png";
      }),
    };
    setFalAgentAdapterForTests(adapterMock);
  });

  afterEach(() => {
    setFalAgentAdapterForTests(null);
    resetDbCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("journals, creates, deduplicates duplicate submits, and rejects mismatched replay", async () => {
    const { session } = createSessionRecord(true);
    const conv = createConversation(session.id);
    const cmdId = crypto.randomUUID();

    const first = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: cmdId,
      text: "Blue ceramic mug",
      attachments: [],
    });
    expect(first.replayed).toBe(false);
    expect(first.snapshot.providerResponseId).toBe("prov-resp-1");
    expect(first.snapshot.artifacts).toHaveLength(1);
    expect(createCalls).toHaveLength(1);

    // Same commandId + same body = replay, zero extra provider call
    const replay = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: cmdId,
      text: "Blue ceramic mug",
      attachments: [],
    });
    expect(replay.replayed).toBe(true);
    expect(replay.localResponseId).toBe(first.localResponseId);
    expect(createCalls).toHaveLength(1);

    // Same commandId + different body = 409 Conflict
    await expect(
      sendMessageCommand({
        ownerSessionId: session.id,
        conversationId: conv.local_id,
        commandId: cmdId,
        text: "Different prompt",
        attachments: [],
      }),
    ).rejects.toMatchObject({ status: 409, code: "COMMAND_PAYLOAD_MISMATCH" });
  });

  it("refines an artifact in the same fal conversation using fal.input_artifact", async () => {
    const { session } = createSessionRecord(true);
    const conv = createConversation(session.id);

    const first = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: crypto.randomUUID(),
      text: "Blue ceramic mug",
      attachments: [],
    });
    const artId = first.snapshot.artifacts[0]!.localId;

    await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: crypto.randomUUID(),
      text: "Make the lighting warmer",
      attachments: [{ kind: "artifact", artifactId: artId }],
    });

    expect(createCalls).toHaveLength(2);
    expect(createCalls[1]!.request.conversation).toBe("prov-conv-1");
    expect(createCalls[1]!.request.input).toEqual([
      {
        role: "user",
        content: [
          { type: "input_text", text: "Make the lighting warmer" },
          { type: "fal.input_artifact", artifact_id: "prov-art-1", revision: 1 },
        ],
      },
    ]);
  });

  it("recovers lost acknowledgement with exact same request and idempotency key", async () => {
    const { session } = createSessionRecord(true);
    const conv = createConversation(session.id);
    const cmdId = crypto.randomUUID();

    // First attempt times out without response ID
    vi.mocked(adapterMock.createResponse).mockImplementationOnce(async (request, options) => {
      createCalls.push({ request, idempotencyKey: options?.idempotencyKey });
      throw new AgentRequestError(new Error("socket hang up"), {
        idempotencyKey: options?.idempotencyKey,
      });
    });

    const uncertain = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: cmdId,
      text: "Editorial botanical poster",
      attachments: [],
    });
    expect(uncertain.snapshot.observationState).toBe("interrupted");
    expect(uncertain.snapshot.providerResponseId).toBeNull();
    expect(uncertain.snapshot.canRecover).toBe(true);

    // Simulate process restart by reopening SQLite from disk
    resetDbCacheForTests();
    setDbForTests(openDatabase(dbPath), dbPath);

    const recovered = await recoverResponseCommand(session.id, uncertain.localResponseId);
    expect(recovered.providerResponseId).toBe("prov-resp-2");
    expect(createCalls).toHaveLength(2);
    expect(createCalls[1]!.idempotencyKey).toBe(createCalls[0]!.idempotencyKey);
    expect(createCalls[1]!.request).toEqual(createCalls[0]!.request);
  });

  it("handles clarification questions, approval validation, and cancellation honestly", async () => {
    const { session } = createSessionRecord(true);
    const conv = createConversation(session.id);

    vi.mocked(adapterMock.createResponse).mockResolvedValueOnce(
      makeView({
        id: "prov-wait-1",
        conversationId: "prov-conv-1",
        status: "in_progress",
        fal: {
          conversation_id: "prov-conv-1",
          phase: "waiting_for_input",
          sequence_number: 2,
          pending_input_ids: ["in-1"],
          final_artifact_ids: [],
        },
        output: [
          {
            id: "in-1",
            type: "fal.input_request",
            status: "pending",
            kind: "clarification",
            prompt: "Pick a backdrop",
            questions: [
              {
                id: "q1",
                text: "Backdrop",
                multiple: false,
                allow_text: false,
                options: [
                  { id: "sand", label: "Warm sand" },
                  { id: "slate", label: "Cool slate" },
                ],
              },
            ],
          },
        ],
      }),
    );

    vi.mocked(adapterMock.retrieveResponse).mockResolvedValueOnce(
      makeView({
        id: "prov-wait-1",
        conversationId: "prov-conv-1",
        status: "in_progress",
        fal: {
          conversation_id: "prov-conv-1",
          phase: "waiting_for_input",
          sequence_number: 2,
          pending_input_ids: ["in-1"],
          final_artifact_ids: [],
        },
        output: [
          {
            id: "in-1",
            type: "fal.input_request",
            status: "pending",
            kind: "clarification",
            prompt: "Pick a backdrop",
            questions: [
              {
                id: "q1",
                text: "Backdrop",
                multiple: false,
                allow_text: false,
                options: [
                  { id: "sand", label: "Warm sand" },
                  { id: "slate", label: "Cool slate" },
                ],
              },
            ],
          },
        ],
      }),
    );

    const created = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: crypto.randomUUID(),
      text: "Photo of mug",
      attachments: [],
    });
    expect(created.snapshot.status).toBe("waiting_for_input");

    // Answering with a valid option resumes the SAME response
    const resumed = await answerPendingInputCommand({
      ownerSessionId: session.id,
      localResponseId: created.localResponseId,
      commandId: crypto.randomUUID(),
      answer: {
        kind: "question",
        inputId: "in-1",
        answers: [{ questionId: "q1", selectedOptionIds: ["sand"] }],
      },
    });
    expect(resumed.providerResponseId).toBe("prov-wait-1");
    expect(resumed.status).toBe("in_progress");
    expect(answerCalls).toHaveLength(1);

    // Cancel requests provider cancellation and preserves "cancelling" (not fake "cancelled")
    const cancelling = await cancelResponseCommand(session.id, created.localResponseId);
    expect(cancelling.status).toBe("cancelling");
    expect(cancelCalls).toEqual(["prov-wait-1"]);
  });

  it("enforces session ownership isolation and redacts secrets from error text", async () => {
    const a = createSessionRecord(true).session;
    const b = createSessionRecord(true).session;
    const convA = createConversation(a.id);

    const created = await sendMessageCommand({
      ownerSessionId: a.id,
      conversationId: convA.local_id,
      commandId: crypto.randomUUID(),
      text: "Private prompt",
      attachments: [],
    });
    const artId = created.snapshot.artifacts[0]!.localId;

    expect(listOwnedConversations(b.id)).toHaveLength(0);
    expect(() => getOwnedConversationDetail(b.id, convA.local_id)).toThrowError(/not found/i);
    expect(() => getOwnedResponseRow(b.id, created.localResponseId)).toThrowError(/not found/i);
    await expect(cancelResponseCommand(b.id, created.localResponseId)).rejects.toMatchObject({ status: 404 });
    await expect(recoverResponseCommand(b.id, created.localResponseId)).rejects.toMatchObject({ status: 404 });
    await expect(refreshArtifactCommand(b.id, artId)).rejects.toMatchObject({ status: 404 });

    const attachments = [{ kind: "artifact" as const, artifactId: artId }];
    await expect(sendMessageCommand({ ...submission(b.id), attachments })).rejects.toMatchObject({ status: 404 });
    await expect(sendMessageCommand({ ...submission(a.id), attachments })).rejects.toMatchObject({ code: "ARTIFACT_WRONG_CONVERSATION" });
    expect(adapterMock.createResponse).toHaveBeenCalledTimes(1);

    const redacted = sanitizeErrorText("Failed auth with Key fal_test_canary_secret_value_99999 on https://fal.run/x?token=abc");
    expect(redacted).not.toContain("fal_test_canary_secret_value_99999");
    expect(redacted).not.toContain("token=abc");
  });

  it("enforces daily session quota and rejects invalid uploads before storage call", async () => {
    const { session } = createSessionRecord(true);
    const conv = createConversation(session.id);

    for (let i = 0; i < 3; i++) {
      await sendMessageCommand({
        ownerSessionId: session.id,
        conversationId: conv.local_id,
        commandId: crypto.randomUUID(),
        text: `Prompt ${i + 1}`,
        attachments: [],
      });
    }

    await expect(
      sendMessageCommand({
        ownerSessionId: session.id,
        conversationId: conv.local_id,
        commandId: crypto.randomUUID(),
        text: "Over quota prompt",
        attachments: [],
      }),
    ).rejects.toMatchObject({ status: 429, code: "SESSION_QUOTA_EXCEEDED" });

    // Reject SVG masquerading as PNG before calling storage.upload
    await expect(
      uploadReferenceImageCommand({
        ownerSessionId: session.id,
        bytes: new TextEncoder().encode("<svg></svg>"),
        declaredMime: "image/png",
        originalFilename: "evil.svg",
      }),
    ).rejects.toMatchObject({ status: 415 });
    const bytes = await import("node:fs").then(fs => fs.readFileSync("public/inspiration/product-campaign.jpg"));
    const file = { ownerSessionId: session.id, declaredMime: "image/jpeg", originalFilename: "mug.jpg", bytes };
    await expect(uploadReferenceImageCommand({ ...file, bytes: bytes.subarray(0, 50) })).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    await expect(uploadReferenceImageCommand({ ...file, declaredMime: "image/png" })).rejects.toMatchObject({ code: "MIME_MISMATCH" });
    expect(uploadCalls).toBe(0);
    const upload = await uploadReferenceImageCommand(file);
    await expect(sendMessageCommand({ ...submission(), attachments: [{kind: "upload", uploadId: upload.localId}] }))
      .rejects.toMatchObject({ status: 404 });
    expect(uploadCalls).toBe(1);
  });

  function submission(owner = createSessionRecord(true).session.id) {
    return { ownerSessionId: owner, conversationId: createConversation(owner).local_id,
      commandId: crypto.randomUUID(), text: "Still life", attachments: [] };
  }

  it("never recreates a definitive rejection, even through explicit recovery", async () => {
    const input = submission();
    vi.mocked(adapterMock.createResponse).mockRejectedValueOnce(new AgentRequestError({ status: 422 }));
    await expect(sendMessageCommand(input)).rejects.toMatchObject({ status: 422 });
    const detail = getOwnedConversationDetail(input.ownerSessionId, input.conversationId);
    const recovered = await recoverResponseCommand(input.ownerSessionId, detail.responses[0]!.localId);
    expect(recovered.status).toBe("failed");
    expect(adapterMock.createResponse).toHaveBeenCalledTimes(1);
    expect(getQuotaUsage(input.ownerSessionId).sessionStartsUsed).toBe(0);
  });

  it("prevents duplicate concurrent starts, enforces global limits and fails closed on a journal error", async () => {
    const input = submission();
    const db = getDb();
    db.exec("CREATE TRIGGER fail_before_create BEFORE INSERT ON commands BEGIN SELECT RAISE(ABORT, 'unwritable'); END");
    await expect(sendMessageCommand(input)).rejects.toThrow(/unwritable/);
    expect(adapterMock.createResponse).not.toHaveBeenCalled();
    expect(getQuotaUsage(input.ownerSessionId).globalStartsUsed).toBe(0);
    db.exec("DROP TRIGGER fail_before_create");
    process.env.GLOBAL_DAILY_START_LIMIT = "1";
    const first = sendMessageCommand(input);
    const duplicate = sendMessageCommand(input);
    const conflict = sendMessageCommand(submission(input.ownerSessionId));
    await expect(conflict).rejects.toMatchObject({ code: "SESSION_ACTIVE_GENERATION" });
    expect((await first).localResponseId).toBe((await duplicate).localResponseId);
    await expect(sendMessageCommand(submission())).rejects.toMatchObject({ code: "GLOBAL_QUOTA_EXCEEDED" });
    expect(adapterMock.createResponse).toHaveBeenCalledTimes(1);
  });

  it("keeps one artifact across stale and duplicate snapshots and rejects incorrect identities", async () => {
    const input = submission();
    const { snapshot } = await sendMessageCommand(input);
    const save = (patch: Partial<typeof snapshot>) => persistNormalizedSnapshot(input.ownerSessionId, { ...snapshot, ...patch });
    expect(save({}).artifacts).toHaveLength(1);
    expect(save({ sequence: 1, outputText: "older" }).outputText).toBe(snapshot.outputText);
    expect(save({ status: "in_progress" }).status).toBe("completed");
    expect(() => save({ providerResponseId: "different" })).toThrow(/identity/);
    expect(() => save({ conversationId: crypto.randomUUID() })).toThrow(/identity/);
    expect(save({ status: "incomplete", sequence: 3, artifacts: [] }).artifacts).toHaveLength(1);
  });

  it("releases the active slot on expiry without creating another response", async () => {
    const input = submission();
    vi.mocked(adapterMock.createResponse).mockResolvedValueOnce(makeView({ id: "expired" }));
    const created = await sendMessageCommand(input);
    vi.mocked(adapterMock.retrieveResponse).mockRejectedValueOnce(new AgentRequestError({ status: 404 }));
    const result = await recoverResponseCommand(input.ownerSessionId, created.localResponseId);
    expect(result.observationState).toBe("expired");
    expect(result.canCancel).toBe(false);
    expect(getQuotaUsage(input.ownerSessionId)).toMatchObject({ activeGlobalCount: 0, globalStartsUsed: 1 });
    expect(adapterMock.createResponse).toHaveBeenCalledTimes(1);
  });

  it("validates approval decisions and recovers a lost answer with the identical key after restart", async () => {
    const input = submission();
    const pause = makeView({ id: "approval", fal: {
      conversation_id: "prov-conv-1", phase: "waiting_for_input", sequence_number: 2,
      pending_input_ids: ["decision"], final_artifact_ids: [],
    }, output: [{ id: "decision", type: "fal.input_request", status: "pending", kind: "approval",
      prompt: "Continue?", target: { item_id: "item", revision: 1 }, accepted_answers: ["reject"] }] });
    vi.mocked(adapterMock.createResponse).mockResolvedValueOnce(pause);
    vi.mocked(adapterMock.retrieveResponse).mockResolvedValue(pause);
    const created = await sendMessageCommand(input);
    const answer = (decision: "approve" | "reject") => answerPendingInputCommand({
      ownerSessionId: input.ownerSessionId, localResponseId: created.localResponseId, commandId: crypto.randomUUID(),
      answer: { kind: "approval", inputId: "decision", decision },
    });
    await expect(answer("approve")).rejects.toMatchObject({ code: "DECISION_NOT_ALLOWED" });
    expect(adapterMock.answerResponse).not.toHaveBeenCalled();
    vi.mocked(adapterMock.answerResponse).mockRejectedValueOnce(new Error("disconnect"));
    await expect(answer("reject")).rejects.toMatchObject({ recoverable: true });
    resetDbCacheForTests();
    await expect(answer("reject")).rejects.toMatchObject({ code: "ANSWER_PENDING" });
    const resumed = await recoverResponseCommand(input.ownerSessionId, created.localResponseId);
    expect(resumed.hasPendingSubmission).toBe(false);
    const calls = vi.mocked(adapterMock.answerResponse).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    expect(adapterMock.createResponse).toHaveBeenCalledTimes(1);
  });

  it("isolates quota reservations even when two sessions use the same client UUID", async () => {
    const first = submission();
    const second = { ...submission(), commandId: first.commandId };
    await sendMessageCommand(first);
    await sendMessageCommand(second);
    expect(getQuotaUsage(first.ownerSessionId)).toMatchObject({ globalStartsUsed: 2, sessionStartsUsed: 1 });
    expect(getQuotaUsage(second.ownerSessionId).sessionStartsUsed).toBe(1);
  });
});
