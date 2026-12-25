import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { ConversationDetailDTO, ResponseSnapshotDTO } from "../../lib/shared/contracts";
import { encodeSseEvent } from "../../lib/shared/sse";

/**
 * Opt-in visual QA screenshot harness using deterministic test-only network fixtures.
 * NEVER represents real fal generation. Run only with CAPTURE_QA=1.
 */
test.describe("Visual QA state captures (test fixtures)", () => {
  test.skip(process.env.CAPTURE_QA !== "1", "Opt-in screenshot capture");

  test("captures real empty states and fixture-driven interaction states", async ({ page, isMobile }) => {
    const outDir = path.resolve("docs/screenshots/qa");
    fs.mkdirSync(outDir, { recursive: true });
    const now = new Date().toISOString();

    if (!isMobile) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await expect(page.getByRole("heading", { name: /Make something worth a second look/i })).toBeVisible();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(outDir, "01-desktop-empty.png"), fullPage: false });
      await page.screenshot({ path: path.resolve("docs/screenshots/desktop.png"), fullPage: false });

      // Library empty
      await page.locator("aside").getByRole("button", { name: "Library" }).click();
      await expect(page.getByRole("heading", { name: "Generated works" })).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(outDir, "15-desktop-library.png") });
    } else {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await expect(page.getByRole("heading", { name: /Make something worth a second look/i })).toBeVisible();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(outDir, "02-mobile-empty.png"), fullPage: false });
      await page.screenshot({ path: path.resolve("docs/screenshots/mobile.png"), fullPage: false });
      return;
    }

    // Fixture-driven states (clearly labeled as test previews)
    const convId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const respId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const respRefinedId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const art1 = {
      localId: "11111111-1111-4111-8111-111111111111",
      localResponseId: respId,
      providerArtifactId: "fixture-art-1",
      kind: "image" as const,
      title: "Ceramic study (fixture)",
      primaryFile: { role: "primary", url: "/inspiration/product-campaign.jpg", mimeType: "image/jpeg" },
      files: [{ role: "primary", url: "/inspiration/product-campaign.jpg", mimeType: "image/jpeg" }],
      createdAt: now,
    };

    const makeDetail = (responses: ResponseSnapshotDTO[], activeResponseId: string | null = null, extraMessages: ConversationDetailDTO["messages"] = []): ConversationDetailDTO => ({
      localId: convId,
      title: "Ceramic mug campaign",
      providerConversationLinked: true,
      messages: [
        {
          localId: "u1",
          conversationId: convId,
          role: "user",
          text: "Create a minimalist studio product photograph of a handmade speckled blue ceramic mug on travertine stone in morning light.",
          localResponseId: respId,
          attachments: [
            { id: "att-1", kind: "url", name: "reference.jpg", previewUrl: "/inspiration/editorial-botanical.jpg" },
          ],
          createdAt: now,
        },
        ...extraMessages,
      ],
      responses,
      artifacts: responses.flatMap((r) => r.artifacts),
      activeResponseId,
      createdAt: now,
      updatedAt: now,
    });

    let currentDetail: ConversationDetailDTO = makeDetail([
      {
        localId: respId,
        conversationId: convId,
        providerResponseId: "fixture-resp-1",
        providerConversationId: "fixture-conv-1",
        status: "completed",
        phase: "terminal",
        sequence: 3,
        outputText: "Here is a clean still study using warm travertine and soft morning window shadows. Use Refine to adjust the backdrop tone, camera distance, or animate the light.",
        operations: [],
        pendingInputs: [],
        artifacts: [art1],
        error: null,
        partialErrors: [],
        observationState: "idle",
        startedAt: now,
        updatedAt: now,
        completedAt: now,
        canCancel: false,
        canRecover: false,
        hasPendingSubmission: false,
      },
    ]);

    await page.route("**/api/session", (r) =>
      r.fulfill({
        json: {
          authenticated: true,
          configured: true,
          requiresAccessCode: false,
          accessGranted: true,
          videoStarterEnabled: false,
          limits: { maxPromptChars: 4000, maxAttachments: 2, maxUploadBytes: 10485760, sessionDailyStartLimit: 5, sessionStartsUsed: 1, globalDailyStartLimit: 15, globalStartsUsed: 1 },
        },
      }),
    );
    await page.route("**/api/conversations", (r) =>
      r.fulfill({
        json: {
          conversations: [
            {
              localId: convId,
              title: "Ceramic mug campaign",
              hasActiveResponse: Boolean(currentDetail.activeResponseId),
              activeStatus: null,
              thumbnailUrl: "/inspiration/product-campaign.jpg",
              artifactCount: 1,
              updatedAt: now,
              createdAt: now,
            },
          ],
        },
      }),
    );
    await page.route(`**/api/conversations/${convId}`, (r) => r.fulfill({ json: { conversation: currentDetail } }));
    await page.route("**/api/recipes", (r) =>
      r.fulfill({
        json: {
          recipes: [
            {
              localId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
              name: "Travertine studio packshot",
              prompt: "Minimalist studio photograph on warm travertine stone with crisp morning shadows.",
              intent: "image",
              createdAt: now,
              updatedAt: now,
            },
          ],
        },
      }),
    );
    await page.route("**/api/responses/*/stream", (r) => {
      const snap = currentDetail.responses[0]!;
      return r.fulfill({
        contentType: "text/event-stream",
        body: encodeSseEvent({ type: "snapshot", data: snap }),
      });
    });

    // 03 Desktop active conversation + artifact + attachment + history thumbnail
    await page.goto(`/chat/${convId}`);
    await expect(page.getByText(/Here is a clean still study/i)).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "03-desktop-active.png") });

    // 07 Lightbox modal
    await page.getByRole("button", { name: "Expand media" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "07-lightbox.png") });
    await page.keyboard.press("Escape");

    // 08 Refinement chip in composer
    await page.getByRole("button", { name: "Refine" }).click();
    await expect(page.getByText(/Refining selected artifact/i)).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "08-refine-chip.png") });

    // 04 Mobile active conversation
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/chat/${convId}`);
    await expect(page.getByText(/Here is a clean still study/i)).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "04-mobile-active.png") });

    // Back to desktop for remaining states
    await page.setViewportSize({ width: 1440, height: 900 });

    // 09 Clarification request
    currentDetail = makeDetail(
      [
        {
          localId: respRefinedId,
          conversationId: convId,
          providerResponseId: "fixture-resp-q",
          providerConversationId: "fixture-conv-1",
          status: "waiting_for_input",
          phase: "waiting_for_input",
          sequence: 2,
          outputText: "",
          operations: [],
          pendingInputs: [
            {
              inputId: "in-q",
              kind: "question",
              prompt: "Before I compose the final frame, choose your preferred lighting direction.",
              questions: [
                {
                  id: "q-light",
                  prompt: "Lighting mood",
                  allowMultiple: false,
                  allowFreeText: true,
                  required: true,
                  options: [
                    { id: "morning", label: "Crisp morning side light", description: "Hard geometric window shadows" },
                    { id: "overcast", label: "Soft overcast daylight", description: "Even tonal roll-off with minimal shadows" },
                  ],
                },
              ],
            },
          ],
          artifacts: [],
          error: null,
          partialErrors: [],
          observationState: "idle",
          startedAt: now,
          updatedAt: now,
          completedAt: null,
          canCancel: true,
          canRecover: false,
          hasPendingSubmission: false,
        },
      ],
      respRefinedId,
    );
    await page.goto(`/chat/${convId}`);
    await expect(page.getByRole("heading", { name: "One detail before I continue" })).toBeVisible();
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(outDir, "09-clarification.png") });

    // 10 Approval request
    currentDetail = makeDetail(
      [
        {
          localId: respRefinedId,
          conversationId: convId,
          providerResponseId: "fixture-resp-a",
          providerConversationId: "fixture-conv-1",
          status: "waiting_for_input",
          phase: "waiting_for_input",
          sequence: 2,
          outputText: "",
          operations: [],
          pendingInputs: [
            {
              inputId: "in-a",
              kind: "approval",
              prompt: "Proceed with animating this frame into a short video sequence?",
              questions: [],
              approval: {
                id: "in-a",
                title: "Approve motion pass",
                description: "Proceed with animating this frame into a short video sequence?",
                target: "step_motion_01",
                allowApprove: true,
                allowReject: true,
              },
            },
          ],
          artifacts: [],
          error: null,
          partialErrors: [],
          observationState: "idle",
          startedAt: now,
          updatedAt: now,
          completedAt: null,
          canCancel: true,
          canRecover: false,
          hasPendingSubmission: false,
        },
      ],
      respRefinedId,
    );
    await page.goto(`/chat/${convId}`);
    await expect(page.getByText("Approve motion pass")).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "10-approval.png") });

    // 11 Active generation state + 12 Recovery state
    currentDetail = makeDetail(
      [
        {
          localId: respRefinedId,
          conversationId: convId,
          providerResponseId: "fixture-resp-run",
          providerConversationId: "fixture-conv-1",
          status: "in_progress",
          phase: "running",
          sequence: 1,
          outputText: "",
          operations: [{ id: "op1", label: "Generating media", status: "running" }],
          pendingInputs: [],
          artifacts: [],
          error: null,
          partialErrors: [],
          observationState: "interrupted",
          startedAt: new Date(Date.now() - 18_000).toISOString(),
          updatedAt: now,
          completedAt: null,
          canCancel: true,
          canRecover: true,
          hasPendingSubmission: false,
        },
      ],
      respRefinedId,
    );
    await page.goto(`/chat/${convId}`);
    await expect(page.getByRole("button", { name: "Reconnect" })).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "11-activity-recovery.png") });

    // 13 Error state
    currentDetail = makeDetail([
      {
        localId: respId,
        conversationId: convId,
        providerResponseId: "fixture-resp-err",
        providerConversationId: "fixture-conv-1",
        status: "failed",
        phase: "terminal",
        sequence: 2,
        outputText: "",
        operations: [],
        pendingInputs: [],
        artifacts: [],
        error: {
          code: "PROVIDER_AUTH_ERROR",
          message: "The server's fal credentials lack permission for the Agent API (HTTP 403).",
          recoverable: false,
          retryable: false,
        },
        partialErrors: [],
        observationState: "error",
        startedAt: now,
        updatedAt: now,
        completedAt: now,
        canCancel: false,
        canRecover: false,
        hasPendingSubmission: false,
      },
    ]);
    await page.goto(`/chat/${convId}`);
    await expect(page.getByText(/HTTP 403/i)).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "13-error.png") });
  });
});
