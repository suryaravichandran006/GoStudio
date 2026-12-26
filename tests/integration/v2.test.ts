import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentArtifact, AgentPlanBlock, AgentRequest, AgentResponseView } from "@fal-ai/client";
import { openDatabase, resetDbCacheForTests, setDbForTests } from "@/lib/server/db";
import {
  deleteAccountDataForSession,
  getAccountForSession,
  loginAccountForSession,
  logoutAccountFromSession,
  registerAccountForSession,
} from "@/lib/server/accounts";
import {
  runPlanCommand,
  selectFinalArtifactsCommand,
  sendMessageCommand,
  updatePlanCommand,
  uploadReferenceImageCommand,
} from "@/lib/server/commands";
import { setFalAgentAdapterForTests, type FalAgentAdapter } from "@/lib/server/fal/adapter";
import {
  createConversation,
  createOwnedRecipe,
  getOwnedConversationDetail,
  listOwnedConversations,
  listOwnedLibraryArtifacts,
  listOwnedRecipes,
} from "@/lib/server/repositories";
import { createSessionRecord } from "@/lib/server/session";
import {
  addShareComment,
  createOrReuseShareLink,
  getPublicSharedConversation,
  revokeShareLink,
} from "@/lib/server/shares";
import { detectMediaMimeFromBytes } from "@/lib/shared/validation";
import { formatPromptWithIntent } from "@/lib/shared/presentation";

function makeView(
  id: string,
  convId: string,
  output: AgentResponseView["output"],
  finalIds: string[] = [],
  seq = 2,
): AgentResponseView {
  return {
    id,
    status: "completed",
    output,
    error: null,
    usage: null,
    fal: {
      conversation_id: convId,
      phase: "finished",
      sequence_number: seq,
      pending_input_ids: [],
      final_artifact_ids: finalIds,
    },
    get output_text() {
      return "Done.";
    },
    get artifacts() {
      return output.filter((i): i is AgentArtifact => i.type === "fal.artifact");
    },
    get final_artifacts() {
      return this.artifacts.filter((a) => finalIds.includes(a.id));
    },
    get pending_inputs() {
      return [];
    },
  };
}

describe("FRAME Version 2 full-stack capabilities", () => {
  let tmpDir: string;
  let capturedRequests: AgentRequest[];
  let selectFinalSpy: ReturnType<typeof vi.fn>;
  let updatePlanSpy: ReturnType<typeof vi.fn>;
  let runPlanSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-v2-"));
    const dbPath = path.join(tmpDir, "frame.db");
    process.env.DATABASE_PATH = dbPath;
    process.env.FAL_KEY = "fal_test_v2_key";
    process.env.SESSION_SECRET = "test-v2-secret-0123456789abcdef";
    resetDbCacheForTests();
    setDbForTests(openDatabase(dbPath), dbPath);

    capturedRequests = [];
    selectFinalSpy = vi.fn(async (respId, input) =>
      makeView(
        respId,
        "prov-c-1",
        [
          {
            id: "prov-a-1",
            type: "fal.artifact",
            kind: "media",
            media_type: "image",
            revision: 1,
            files: [{ role: "primary", url: "https://cdn.example.com/a1.png", mime_type: "image/png" }],
          },
          {
            id: "prov-a-2",
            type: "fal.artifact",
            kind: "media",
            media_type: "audio",
            revision: 1,
            files: [{ role: "primary", url: "https://cdn.example.com/track.mp3", mime_type: "audio/mpeg" }],
          },
        ],
        input.artifact_ids,
        input.expected_sequence_number + 1,
      ),
    );
    updatePlanSpy = vi.fn(async (planId, change): Promise<AgentPlanBlock> => ({
      type: "fal.block",
      id: planId,
      kind: "plan",
      revision: change.expected_revision + 1,
      fallback_text: "Updated plan",
      data: {
        title: change.title,
        steps: change.steps.map((s: { id?: string; label: string; requires_approval: boolean }, idx: number) => ({
          id: s.id ?? `step-${idx + 1}`,
          label: s.label,
          requires_approval: s.requires_approval,
        })),
      },
    }));
    runPlanSpy = vi.fn(async () =>
      makeView("prov-plan-resp", "prov-c-1", [
        {
          id: "prov-3d-1",
          type: "fal.artifact",
          kind: "media",
          media_type: "3d",
          revision: 1,
          files: [{ role: "primary", url: "https://cdn.example.com/vase.glb", mime_type: "model/gltf-binary" }],
        },
      ]),
    );

    const mockAdapter: FalAgentAdapter = {
      createResponse: vi.fn(async (req) => {
        capturedRequests.push(req);
        return makeView("prov-r-1", req.conversation ?? "prov-c-1", [
          {
            id: "msg-1",
            type: "message",
            role: "assistant",
            status: "completed",
            content: [
              { type: "output_text", text: "Generated two outputs.", annotations: [] },
              {
                type: "fal.block",
                id: "plan-1",
                kind: "plan",
                revision: 1,
                fallback_text: "Plan",
                data: {
                  title: "Campaign plan",
                  steps: [{ id: "s1", label: "Generate hero still", requires_approval: true }],
                },
              },
            ],
          },
          {
            id: "prov-a-1",
            type: "fal.artifact",
            kind: "media",
            media_type: "image",
            revision: 1,
            files: [{ role: "primary", url: "https://cdn.example.com/a1.png", mime_type: "image/png" }],
          },
          {
            id: "prov-a-2",
            type: "fal.artifact",
            kind: "media",
            media_type: "audio",
            revision: 1,
            files: [{ role: "primary", url: "https://cdn.example.com/track.mp3", mime_type: "audio/mpeg" }],
          },
        ]);
      }),
      retrieveResponse: vi.fn(),
      async *streamResponse() {},
      answerResponse: vi.fn(),
      cancelResponse: vi.fn(),
      retrieveArtifact: vi.fn(),
      uploadFile: vi.fn(async () => "https://storage.example.com/ref.mp4"),
      listAgentModels: vi.fn(async () => [{ id: "fal-agent-v1", label: "FRAME Default", tag: "recommended" as const }]),
      selectFinalArtifacts: selectFinalSpy as unknown as FalAgentAdapter["selectFinalArtifacts"],
      updatePlan: updatePlanSpy as unknown as FalAgentAdapter["updatePlan"],
      runPlan: runPlanSpy as unknown as FalAgentAdapter["runPlan"],
    };
    setFalAgentAdapterForTests(mockAdapter);
  });

  afterEach(() => {
    setFalAgentAdapterForTests(null);
    resetDbCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("detects MP4/WebM/MP3/WAV magic bytes and forwards input_file + generation_settings_overrides", async () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0, 0, 0, 0, 0, 0, 0, 0]);
    const wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    expect(detectMediaMimeFromBytes(mp4)).toBe("video/mp4");
    expect(detectMediaMimeFromBytes(webm)).toBe("video/webm");
    expect(detectMediaMimeFromBytes(mp3)).toBe("audio/mpeg");
    expect(detectMediaMimeFromBytes(wav)).toBe("audio/wav");

    const { session } = createSessionRecord(true);
    const upload = await uploadReferenceImageCommand({
      ownerSessionId: session.id,
      bytes: mp4,
      declaredMime: "video/mp4",
      originalFilename: "clip.mp4",
    });
    expect(upload.mimeType).toBe("video/mp4");

    const conv = createConversation(session.id);
    await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: crypto.randomUUID(),
      text: "Restyle motion",
      attachments: [{ kind: "upload", uploadId: upload.localId }],
      settings: {
        model: "fal-agent-v1",
        aspectRatio: "16:9",
        resolution: "1080p",
        duration: 5,
        generateAudio: true,
        reviewBeforeGenerating: true,
      },
    });

    expect(capturedRequests[0]?.model).toBe("fal-agent-v1");
    expect(capturedRequests[0]?.fal?.generation_settings_overrides?.preferences).toEqual({
      aspect_ratio: "16:9",
      resolution: "1080p",
      duration: 5,
      generate_audio: true,
    });
    expect(capturedRequests[0]?.fal?.generation_settings_overrides?.reviewBeforeGenerating).toBe(true);
    expect(capturedRequests[0]?.input).toEqual([
      {
        role: "user",
        content: [
          { type: "input_text", text: "Restyle motion" },
          { type: "input_file", file_url: "https://storage.example.com/ref.mp4", mime_type: "video/mp4" },
        ],
      },
    ]);
  });

  it("handles final artifact selection, editable plans, and audio/3D artifacts", async () => {
    const { session } = createSessionRecord(true);
    const conv = createConversation(session.id);

    const res = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: conv.local_id,
      commandId: crypto.randomUUID(),
      text: "Hero still + soundtrack",
      attachments: [],
    });

    expect(res.snapshot.artifacts.map((a) => a.kind)).toEqual(["image", "audio"]);
    expect(res.snapshot.plans?.[0]?.id).toBe("plan-1");

    const finalArt = res.snapshot.artifacts[0]!;
    const selected = await selectFinalArtifactsCommand({
      ownerSessionId: session.id,
      localResponseId: res.localResponseId,
      localArtifactIds: [finalArt.localId],
      expectedSequenceNumber: res.snapshot.sequence,
    });
    expect(selectFinalSpy).toHaveBeenCalledTimes(1);
    expect(selected.artifacts.find((a) => a.localId === finalArt.localId)?.isFinal).toBe(true);
    expect(listOwnedLibraryArtifacts(session.id).find((a) => a.localId === finalArt.localId)?.isFinal).toBe(true);

    const updatedPlan = await updatePlanCommand({
      ownerSessionId: session.id,
      planId: "plan-1",
      conversationId: conv.local_id,
      expectedRevision: 1,
      title: "Updated campaign",
      steps: [{ id: "s1", label: "Generate refined still", modelPinned: false, requiresApproval: true }],
    });
    expect(updatedPlan.revision).toBe(2);

    const ran = await runPlanCommand({
      ownerSessionId: session.id,
      planId: "plan-1",
      conversationId: conv.local_id,
      expectedRevision: 2,
    });
    expect(ran.artifacts[0]?.kind).toBe("3d");
  });

  it("syncs conversations and recipes across devices via local accounts and deletes local data cleanly", () => {
    const device1 = createSessionRecord(true).session;
    const device2 = createSessionRecord(true).session;

    const conv = createConversation(device1.id, "Cross-device thread");
    createOwnedRecipe(device1.id, { name: "Synced brief", prompt: "Warm light", intent: "audio" });

    const user = registerAccountForSession(device1.id, {
      email: "maya@studio.example",
      displayName: "Maya",
      password: "strong-password-123",
    });
    expect(getAccountForSession(device1.id)?.email).toBe(user.email);

    // Device 2 cannot see device 1's data before signing in
    expect(listOwnedConversations(device2.id)).toHaveLength(0);

    // Wrong password rejected
    expect(() =>
      loginAccountForSession(device2.id, { email: "maya@studio.example", password: "wrong" }),
    ).toThrowError(/incorrect/i);

    // Signing in syncs thread & recipe across devices
    loginAccountForSession(device2.id, { email: "maya@studio.example", password: "strong-password-123" });
    expect(listOwnedConversations(device2.id).map((c) => c.localId)).toContain(conv.local_id);
    expect(listOwnedRecipes(device2.id)).toHaveLength(1);
    expect(getOwnedConversationDetail(device2.id, conv.local_id).title).toBe("Cross-device thread");

    logoutAccountFromSession(device2.id);
    expect(getAccountForSession(device2.id)).toBeNull();
    expect(listOwnedConversations(device2.id)).toHaveLength(0);

    const deleted = deleteAccountDataForSession(device1.id);
    expect(deleted.deletedConversations).toBe(1);
    expect(deleted.deletedRecipes).toBe(1);
    expect(getAccountForSession(device1.id)).toBeNull();
  });

  it("manages revocable read-only share links and reviewer comments", () => {
    const owner = createSessionRecord(true).session;
    const other = createSessionRecord(true).session;
    const conv = createConversation(owner.id, "Client review");

    expect(() => createOrReuseShareLink(other.id, conv.local_id)).toThrowError(/not found/i);

    const share = createOrReuseShareLink(owner.id, conv.local_id);
    expect(createOrReuseShareLink(owner.id, conv.local_id).token).toBe(share.token);

    addShareComment(share.token, { authorName: "Creative Dir", body: "Love the contrast on plate 01." });
    const publicView = getPublicSharedConversation(share.token);
    expect(publicView.title).toBe("Client review");
    expect(publicView.comments).toHaveLength(1);

    revokeShareLink(owner.id, conv.local_id);
    expect(() => getPublicSharedConversation(share.token)).toThrowError(/revoked|unavailable/i);
  });

  it("formats audio and 3D creative intents cleanly", () => {
    expect(formatPromptWithIntent("Warm ambient cello", "audio")).toBe("Create audio: Warm ambient cello");
    expect(formatPromptWithIntent("Ceramic vase", "3d")).toBe("Create a 3D model: Ceramic vase");
    expect(formatPromptWithIntent("Ambient audio track", "audio")).toBe("Ambient audio track");
  });
});
