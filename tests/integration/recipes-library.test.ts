import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentArtifact, AgentResponseView } from "@fal-ai/client";
import { openDatabase, resetDbCacheForTests, setDbForTests } from "@/lib/server/db";
import { setFalAgentAdapterForTests, type FalAgentAdapter } from "@/lib/server/fal/adapter";
import { sendMessageCommand } from "@/lib/server/commands";
import {
  createConversation,
  createOwnedRecipe,
  deleteOwnedRecipe,
  listOwnedConversations,
  listOwnedLibraryArtifacts,
  listOwnedRecipes,
  updateOwnedRecipe,
} from "@/lib/server/repositories";
import { createSessionRecord } from "@/lib/server/session";
import { formatPromptWithIntent } from "@/lib/shared/presentation";

function makeCompletedImageView(responseId: string, convId: string, artId: string): AgentResponseView {
  const output: AgentResponseView["output"] = [
    {
      id: `msg-${responseId}`,
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text: "Done.", annotations: [] }],
    },
    {
      id: artId,
      type: "fal.artifact",
      kind: "media",
      media_type: "image",
      revision: 1,
      files: [{ role: "primary", url: "https://cdn.example.com/plate.png", mime_type: "image/png" }],
    },
  ];
  return {
    id: responseId,
    status: "completed",
    output,
    error: null,
    usage: null,
    fal: {
      conversation_id: convId,
      phase: "finished",
      sequence_number: 2,
      pending_input_ids: [],
      final_artifact_ids: [artId],
    },
    get output_text() {
      return "Done.";
    },
    get artifacts() {
      return output.filter((i): i is AgentArtifact => i.type === "fal.artifact");
    },
    get final_artifacts() {
      return [];
    },
    get pending_inputs() {
      return [];
    },
  };
}

describe("recipes, creative library, thumbnails, and intent framing", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-recipes-"));
    const dbPath = path.join(tmpDir, "frame.db");
    process.env.DATABASE_PATH = dbPath;
    process.env.FAL_KEY = "fal_test_canary_key";
    process.env.SESSION_SECRET = "test-secret";
    resetDbCacheForTests();
    setDbForTests(openDatabase(dbPath), dbPath);

    const mockAdapter: FalAgentAdapter = {
      createResponse: vi.fn(async (req) =>
        makeCompletedImageView("prov-r1", req.conversation ?? "prov-c1", "prov-a1"),
      ),
      retrieveResponse: vi.fn(),
      async *streamResponse() {},
      answerResponse: vi.fn(),
      cancelResponse: vi.fn(),
      retrieveArtifact: vi.fn(),
      uploadFile: vi.fn(),
    };
    setFalAgentAdapterForTests(mockAdapter);
  });

  afterEach(() => {
    setFalAgentAdapterForTests(null);
    resetDbCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("supports session-isolated recipe CRUD", () => {
    const a = createSessionRecord(true).session;
    const b = createSessionRecord(true).session;

    const created = createOwnedRecipe(a.id, {
      name: "Ceramic packshot",
      prompt: "Blue stoneware mug on travertine plinth",
      intent: "image",
    });
    expect(listOwnedRecipes(a.id)).toHaveLength(1);
    expect(listOwnedRecipes(b.id)).toHaveLength(0);

    // Cross-session update/delete rejected with 404
    expect(() => updateOwnedRecipe(b.id, created.localId, { name: "Hijack" })).toThrowError(/not found/i);
    expect(() => deleteOwnedRecipe(b.id, created.localId)).toThrowError(/not found/i);

    const updated = updateOwnedRecipe(a.id, created.localId, { name: "Warm packshot", intent: "auto" });
    expect(updated.name).toBe("Warm packshot");
    expect(updated.intent).toBe("auto");

    deleteOwnedRecipe(a.id, created.localId);
    expect(listOwnedRecipes(a.id)).toHaveLength(0);
  });

  it("populates conversation summary thumbnails and creative library from real owned artifacts only", async () => {
    const a = createSessionRecord(true).session;
    const b = createSessionRecord(true).session;
    const conv = createConversation(a.id);

    await sendMessageCommand({
      ownerSessionId: a.id,
      conversationId: conv.local_id,
      commandId: crypto.randomUUID(),
      text: "Stoneware mug study",
      attachments: [],
    });

    const summariesA = listOwnedConversations(a.id);
    expect(summariesA[0]?.thumbnailUrl).toBe("https://cdn.example.com/plate.png");
    expect(summariesA[0]?.artifactCount).toBe(1);

    const libA = listOwnedLibraryArtifacts(a.id);
    expect(libA).toHaveLength(1);
    expect(libA[0]?.conversationTitle).toBe("Stoneware mug study");
    expect(libA[0]?.promptHint).toBe("Stoneware mug study");

    // Session B sees zero library artifacts
    expect(listOwnedLibraryArtifacts(b.id)).toHaveLength(0);
  });

  it("formats creative intent only when helpful and never double-prefixes", () => {
    expect(formatPromptWithIntent("Minimalist ceramic cup", "auto")).toBe("Minimalist ceramic cup");
    expect(formatPromptWithIntent("Minimalist ceramic cup", "image")).toBe("Create an image: Minimalist ceramic cup");
    expect(formatPromptWithIntent("Product photograph of a cup", "image")).toBe("Product photograph of a cup");
    expect(formatPromptWithIntent("Sunlight on studio wall", "video")).toBe("Create a short video: Sunlight on studio wall");
    expect(formatPromptWithIntent("Short cinematic shot of rain", "video")).toBe("Short cinematic shot of rain");
  });
});
