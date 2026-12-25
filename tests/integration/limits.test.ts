import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { boundedBody, limitRequests } from "@/lib/server/request";
import { resetDbCacheForTests } from "@/lib/server/db";
import { createSessionRecord, getSessionFromRequest, requirePaidAccess } from "@/lib/server/session";

beforeEach(() => {
  vi.stubEnv("DATABASE_PATH", ":memory:");
  vi.stubEnv("SESSION_SECRET", "local_test_secret_at_least_32_chars_long");
  vi.stubEnv("FAL_KEY", "test-only");
});

afterEach(() => {
  resetDbCacheForTests();
  vi.unstubAllEnvs();
});

it("bounds request streams even without a declared length", async () => {
  const req = new Request("https://example.org", { method: "POST", body: "oversize" });
  expect(req.headers.has("content-length")).toBe(false);
  await expect(boundedBody(req, 3)).rejects.toMatchObject({ status: 413 });
});

it("enforces an independent per-scope limit", () => {
  limitRequests("test", 1);
  expect(() => limitRequests("test", 1)).toThrow(/Request limit/);
  expect(() => limitRequests("other", 1)).not.toThrow();
});

it("rejects old access grants after rotation and blocks unsecured production starts", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEMO_ACCESS_CODE", "first");
  const { rawToken } = createSessionRecord(true);
  const req = new NextRequest("https://example.org", { headers: { cookie: "frame_session=" + rawToken } });
  expect(getSessionFromRequest(req)?.accessGranted).toBe(true);
  vi.stubEnv("DEMO_ACCESS_CODE", "second");
  const stale = getSessionFromRequest(req)!;
  expect(stale.accessGranted).toBe(false);
  expect(() => requirePaidAccess(stale)).toThrow(/access code/i);
  vi.stubEnv("DEMO_ACCESS_CODE", "");
  expect(() => requirePaidAccess(stale)).toThrow(/DEMO_ACCESS_CODE/);
});
