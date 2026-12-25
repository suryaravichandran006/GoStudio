import { afterEach, expect, it, vi } from "vitest";
import { createRealFalAgentAdapter, translateProviderError } from "@/lib/server/fal/adapter";
import { normalizeAgentResponse } from "@/lib/server/fal/normalize";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("runs the installed SDK through a local fetch fixture, including background creation and derived getters", async () => {
  vi.stubEnv("FAL_KEY", "test_only_sdk_dummy");
  const transport = vi.fn(async (_url: RequestInfo | URL, init: RequestInit = {}) => {
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ input: "Test", background: true });
    expect(new Headers(init.headers).get("Idempotency-Key")).toEqual("stable");
    return Response.json({
      id: "test-id", status: "completed", error: null, usage: null,
      fal: { phase: "finished", conversation_id: "test-conversation", sequence_number: 4,
        pending_input_ids: [], final_artifact_ids: ["image"] },
      output: [
        { id: "message", type: "message", role: "assistant", content: [{ type: "output_text", text: "Done" }] },
        { id: "image", type: "fal.artifact", kind: "media", media_type: "image",
          files: [{ role: "primary", mime_type: "image/png", url: "https://example.org/test.png" }] },
      ],
    });
  });
  vi.stubGlobal("fetch", transport);
  const view = await createRealFalAgentAdapter().createResponse({ input: "Test" }, { idempotencyKey: "stable" });
  expect(transport).toHaveBeenCalledTimes(1);
  expect(view.final_artifacts[0]?.id).toEqual("image");
  const { snapshot } = normalizeAgentResponse({ view, localResponseId: "local", localConversationId: "thread",
    existingArtifactIdMap: new Map(), makeLocalArtifactId: () => "art", startedAt: new Date().toISOString() });
  expect(snapshot.outputText).toBe("Done");
  expect(snapshot.artifacts[0]?.primaryFile?.url).toBe("https://example.org/test.png");
  expect(JSON.stringify(snapshot)).not.toContain("test_only_sdk_dummy");
});

it("distinguishes a locked account from invalid input without exposing the provider body", async () => {
  vi.stubEnv("FAL_KEY", "test_locked_sdk_dummy");
  vi.stubGlobal("fetch", async () => Response.json({ error: { message: "Account is locked" } }, { status: 403 }));
  const result = await createRealFalAgentAdapter().createResponse({ input: "Test" }).catch(translateProviderError);
  expect(result).toMatchObject({ definitive: true, appError: { code: "PROVIDER_ACCOUNT_LOCKED" } });
});

it.each([
  [401, "Unauthorized", "PROVIDER_INVALID_CREDENTIALS"],
  [403, "Invalid API key", "PROVIDER_INVALID_CREDENTIALS"],
  [403, "Your account has been suspended", "PROVIDER_ACCOUNT_LOCKED"],
  [403, "Missing Agent permission", "PROVIDER_PERMISSION_DENIED"],
  [403, "Forbidden", "PROVIDER_AUTH_ERROR"],
] as const)("classifies %i %s without forwarding sensitive details", async (status, message, code) => {
  vi.stubEnv("FAL_KEY", "test_only_dummy_" + code);
  vi.stubGlobal("fetch", async () => Response.json({ error: { message: message + " private-detail" } }, { status }));
  const result = await createRealFalAgentAdapter().createResponse({ input: "Test" }).catch(translateProviderError);
  expect(result).toMatchObject({ definitive: true, appError: { code } });
  expect(JSON.stringify(result)).not.toContain("private-detail");
});
