import AxeBuilder from "@axe-core/playwright";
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
    test.setTimeout(90000);
    const device = test.info().project.name;
    const outDir = path.resolve("docs/screenshots/qa", device);
    const realDir = path.resolve("docs/screenshots/application", device);
    const now = new Date().toISOString();
    const shot = async (name: string, real = false) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(img => img.decode().catch(() => {})));
      });
      await page.waitForTimeout(100);
      expect(await page.evaluate(() => [...document.querySelectorAll("main, main > div, article, figure, section")]
        .filter(el => el.clientWidth).every(el => el.scrollWidth <= el.clientWidth + 1)), name).toBe(true);
      if (["recipes", "library", "selected", "approval", "error", "refine"].includes(name)) {
        const { violations } = await new AxeBuilder({page}).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        expect(violations.map(v => [v.id, v.nodes.map(n => n.target)]), name).toEqual([]);
      }
      await page.screenshot({ path: path.join(real ? realDir : outDir, name + ".png") });
    };
    const nav = async (name: RegExp) => {
      if (isMobile) await page.getByRole("button", { name: "Open conversation history" }).click();
      await page.locator("aside:visible").getByRole("button", { name }).click();
    };
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Make something worth a second look/i })).toBeVisible();
    await shot("studio", true);
    await page.getByText("Setup details").click();
    await shot("setup", true);
    await page.getByText("Setup details").click();
    expect(await page.locator(".brief-footer").evaluate(el => el.clientHeight)).toBeLessThan(device === "mobile" ? 150 : 205);
    await nav(/Library/);
    await expect(page.getByText("No generated works yet")).toBeVisible();
    await shot("library-empty", true);
    await nav(/Recipes/);
    await expect(page.getByText("No saved recipes yet")).toBeVisible();
    await shot("recipes-empty", true);
    await nav(/^Studio$/);
    await page.getByRole("button", { name: /Product campaign/i }).click();
    await shot("draft", true);
    await page.getByRole("button", { name: "Save brief as recipe" }).click();
    await shot("save", true);
    await page.getByLabel("Recipe name").fill("Morning light");
    await page.getByRole("button", { name: "Save recipe", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await nav(/Recipes/);
    await expect(page.getByText("Morning light", {exact:true})).toBeVisible();
    await shot("recipes", true);
    await page.getByRole("button", { name: /Edit recipe/ }).click();
    await shot("edit", true);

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

    await page.route("**/api/artifacts", r => r.fulfill({ json: {artifacts: [
      { ...art1, conversationId: convId, conversationTitle: "Ceramic mug campaign" },
      { ...art1, localId: "second", title: "Still life (fixture)", conversationId: convId,
        conversationTitle: "Botanical series", primaryFile: {...art1.primaryFile, url: "/inspiration/editorial-botanical.jpg"} }
    ]} }));
    await page.goto(`/chat/${convId}`);
    await expect(page.getByText(/Here is a clean still study/i)).toBeVisible();
    await shot("active");
    await expect(page.getByRole("button", { name: "Refine" })).toBeInViewport({ratio: 1});
    await page.getByRole("button", { name: "Expand media" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shot("lightbox");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Refine" }).click();
    await expect(page.getByText(/Refining in this conversation/i)).toBeVisible();
    await shot("refine");
    await expect(page.getByRole("button", { name: "Expand media" })).toBeInViewport({ratio: 1});
    expect(await page.locator(".brief-editor img").evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(50);
    if (isMobile) {
      await page.getByRole("button", { name: "Open conversation history" }).click();
      await shot("drawer");
      await page.keyboard.press("Escape");
    }
    await nav(/Library/);
    await expect(page.getByRole("button", {name: /Inspect/})).toHaveCount(2);
    await shot("library");
    await page.getByRole("button", {name: /Inspect Ceramic/}).click();
    await page.getByRole("button", {name: "Refine in studio"}).click();
    await expect(page.locator(".brief-editor img")).toHaveCount(1);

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
    await shot("clarification");
    await page.getByRole("radio").first().check();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio").last()).toBeChecked();
    await shot("selected");
    currentDetail.responses[0]!.hasPendingSubmission = true;
    currentDetail.responses[0]!.observationState = "pending_submission";
    await page.reload();
    await expect(page.getByText("Resume with saved answer")).toBeVisible();
    await shot("resume");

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
    await expect(page.getByText(/step_motion_01/)).toBeHidden();
    await shot("approval");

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
    await shot("recovery");
    const task = currentDetail.responses[0]!;
    task.observationState = "live";
    task.canRecover = false;
    await page.route("**/api/responses/*/stream", route => route.fulfill({
      contentType: "text/event-stream", body: encodeSseEvent({ type: "snapshot", data: task })
        + encodeSseEvent({ type: "end", data: { responseId: task.localId, reason: "waiting_for_input" } }),
    }));
    await page.reload();
    await expect(page.getByText("Generating media")).toBeVisible();
    await shot("running");
    task.status = "cancelling";
    await page.reload();
    await expect(page.getByText("Stopping…")).toBeVisible();
    await shot("stopping");
    task.status = "cancelled";
    task.canCancel = false;
    currentDetail.activeResponseId = null;
    await page.reload();
    await expect(page.getByText(/Stopped. Edit/)).toBeVisible();
    await shot("stopped");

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
          code: "PROVIDER_PERMISSION_DENIED",
          message: "The studio key needs additional permissions. Ask the owner to check Agent access.",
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
    await expect(page.getByText(/additional permissions/i).first()).toBeVisible();
    await shot("error");
    await page.getByText("Request details").click();
    await shot("diagnostics");
    await page.route("**/api/uploads", route => route.fulfill({json: {upload: {
      localId: "fixture-upload", name: "product-campaign.jpg"
    }}}));
    await page.locator('input[type="file"]').setInputFiles("public/inspiration/product-campaign.jpg");
    await expect(page.getByText("Uploading…")).toHaveCount(0);
    await shot("attachment");
    await page.getByRole("button", {name: "Remove product-campaign.jpg"}).click();
    await page.route("**/api/artifacts", route => route.fulfill({ status: 503, json: {} }), {times: 1});
    await nav(/Library/);
    await expect(page.getByText("Couldn’t load your library.")).toBeVisible();
    await shot("library-error");
    await page.getByRole("button", {name:"Try again"}).click();
    await expect(page.getByRole("button", {name: /Inspect/})).toHaveCount(2);
    await page.route("**/api/recipes", route => route.fulfill({ status: 503, json: {} }), {times: 1});
    await nav(/Recipes/);
    await expect(page.getByText("Couldn’t load your recipes.")).toBeVisible();
    await shot("recipes-error");
    await page.getByRole("button", {name:"Try again"}).click();
    await expect(page.getByRole("button", {name: "Use brief"})).toBeVisible();
  });
});
