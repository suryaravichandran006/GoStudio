import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { ResponseSnapshotDTO } from "../../lib/shared/contracts";
import { encodeSseEvent } from "../../lib/shared/sse";

async function capture(page: Page, state: string, category = "qa") {
  if (process.env.CAPTURE_QA !== "1") return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: `docs/screenshots/${category}/${test.info().project.name}/${state}.png`});
}

async function checkLayout(page: Page) {
  const violations = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations;
  expect(violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
  expect(await page.evaluate(() => [...document.querySelectorAll("main, main > div, article, figure")].every(el =>
    el.scrollWidth <= el.clientWidth + 1))).toBe(true);
}

test("real routes isolate session history and reject invalid requests", async ({ request, browser, baseURL }) => {
  expect((await request.post("/api/session", { data: {} })).ok()).toBeTruthy();
  expect((await request.post("/api/session", { data: "{" })).status()).toBe(400);
  expect((await request.post("/api/conversations", { data: { owner: "invalid" } })).status()).toBe(422);
  expect((await request.post("/api/conversations", { headers: { Origin: "https://example.org" } })).status()).toBe(403);
  const res = await request.post("/api/conversations", { data: { title: "Session test" } });
  expect(res.status()).toBe(201);
  const path = "/api/conversations/" + (await res.json()).conversation.localId;
  const other = await browser.newContext({ baseURL });
  await other.request.post("/api/session", { data: {} });
  expect((await other.request.get(path)).status()).toBe(404);
  expect((await other.request.patch(path, { data: { archived: true } })).status()).toBe(404);
  expect((await request.get(path)).status()).toBe(200);
  expect((await request.post(path + "/messages", { data: {} })).status()).toBe(503);
  await other.close();
});

test("loading, empty and missing conversation states", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/session", async route => { await gate; await route.continue(); });
  await page.goto("/");
  await expect(page.getByText("Loading conversation…")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send prompt" })).toBeDisabled();
  await capture(page, "loading");
  release();
  await expect(page.getByText("Generation isn’t set up")).toBeVisible();
  await checkLayout(page);
  await page.goto("/chat/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Conversation not found" })).toBeVisible();
  await checkLayout(page);
  await capture(page, "missing", "application");
  await page.getByRole("button", { name: "Start a new conversation" }).click();
  await expect(page.getByRole("heading", { name: /Make something worth a second look/i })).toBeVisible();
});

test("test-only network fixtures exercise retry, disconnect, clarification, preview and refine", async ({ page, isMobile }) => {
  const id = crypto.randomUUID(), responseId = crypto.randomUUID(), now = new Date().toISOString();
  const summary = { localId: id, title: "Ceramic study", createdAt: now, updatedAt: now };
  const running: ResponseSnapshotDTO = {
    localId: responseId, conversationId: id, providerResponseId: "test-response", providerConversationId: "test-thread",
    status: "in_progress", phase: "running", sequence: 1, outputText: "", operations: [], pendingInputs: [],
    artifacts: [], error: null, partialErrors: [], observationState: "live", startedAt: now, updatedAt: now,
    completedAt: null, canCancel: true, canRecover: false, hasPendingSubmission: false,
  };
  const file = { role: "primary", url: "https://example.org/test.png", mimeType: "image/png" };
  const artifact = { localId: crypto.randomUUID(), localResponseId: responseId, providerArtifactId: "test-art",
    kind: "image" as const, title: "Test image", primaryFile: file, files: [file], createdAt: now };
  const completed: ResponseSnapshotDTO = { ...running, sequence: 3, status: "completed", phase: "terminal",
    outputText: "Fixture result", artifacts: [artifact], completedAt: now, canCancel: false };
  const waiting: ResponseSnapshotDTO = { ...running, sequence: 2, status: "waiting_for_input", phase: "waiting_for_input",
    pendingInputs: [{ inputId: "ask", kind: "question", questions: [{ id: "color", prompt: "Pick a color",
      options: [{ id: "blue", label: "Blue" }], required: true, allowMultiple: false, allowFreeText: false }] }] };
  let snapshot: ResponseSnapshotDTO | undefined;
  const commands: string[] = [];
  let observations = 0;
  await page.route(file.url, route => route.fulfill({ contentType: "image/png", body: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2GugAAAAASUVORK5CYII=", "base64") }));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/session") return route.fulfill({ json: { configured: true, accessGranted: true,
      limits: { sessionStartsUsed: 0, sessionDailyStartLimit: 5, globalStartsUsed: 0, globalDailyStartLimit: 10 } } });
    if (path === "/api/recipes") return route.fulfill({ json: { recipes: [] } });
    if (path === "/api/conversations") return route.fulfill({ json: request.method() === "GET"
      ? { conversations: snapshot ? [summary] : [] } : { conversation: summary } });
    if (path.endsWith("/messages")) {
      commands.push(request.postDataJSON().commandId);
      if (commands.length === 1) return route.abort();
      snapshot = running;
      return route.fulfill({ json: { conversationId: id, localResponseId: responseId, snapshot } });
    }
    if (path.endsWith(id)) return route.fulfill({ json: { conversation: { ...summary,
      messages: snapshot ? [{ role: "user", localId: "prompt", localResponseId: responseId, text: "Mug", attachments: [] }] : [],
      responses: snapshot ? [snapshot] : [], artifacts: snapshot?.artifacts ?? [], activeResponseId: snapshot && snapshot !== completed ? responseId : null } } });
    if (path.endsWith("/stream")) {
      observations++;
      const data = observations > 1 ? waiting : running;
      snapshot = data;
      const frame = encodeSseEvent({ type: "snapshot", data });
      return route.fulfill({ contentType: "text/event-stream", body: frame + frame + (data === waiting ?
        encodeSseEvent({ type: "end", data: { responseId, reason: "waiting_for_input" } }) : "") });
    }
    if (path.endsWith("/answer")) {
      expect(request.postDataJSON().answer.answers[0].selectedOptionIds).toEqual(["blue"]);
      snapshot = completed;
    }
    return route.fulfill({ json: { response: snapshot } });
  });
  await page.goto("/");
  const composer = page.getByLabel("Describe what you want to create");
  const send = page.getByRole("button", { name: "Send prompt" });
  await page.getByRole("button", { name: "Attach image reference URL" }).click();
  await page.getByLabel("Add an HTTPS image reference URL").fill("http://localhost/a");
  await page.getByRole("button", { name: "Attach URL" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("HTTPS");
  await capture(page, "link-validation");
  await page.keyboard.press("Escape");
  await composer.fill("Mug");
  if (isMobile) {
    await composer.press("Enter");
    await expect(composer).toHaveValue("Mug\n");
  }
  await send.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("reach the server");
  await capture(page, "network-error");
  await expect(composer).toHaveValue(/Mug/);
  await send.click();
  await expect(page.getByRole("button", { name: "Reconnect" })).toBeVisible();
  expect(commands).toEqual([commands[0], commands[0]]);
  await checkLayout(page);
  await page.reload();
  await expect(page.getByText("Pick a color")).toHaveCount(1);
  await checkLayout(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("choose");
  await capture(page, "required");
  const blue = page.getByRole("radio", { name: "Blue" });
  await expect(blue).toBeFocused();
  await blue.press("Space");
  await expect(blue).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Fixture result")).toHaveCount(1);
  await checkLayout(page);
  const expand = page.getByRole("button", { name: "Expand media" });
  await expand.click();
  await expect(page.getByRole("button", { name: "Close preview" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();
  await page.getByRole("button", { name: "Refine" }).click();
  await expect(composer).toBeFocused();
  await expect(page.getByText("Refine: Test image")).toBeVisible();
  expect(commands).toHaveLength(2);
});

test("access code errors, keyboard focus and exhausted quota", async ({ page }) => {
  let unlocked = false;
  await page.route("**/api/session", async route => {
    const input = route.request().postDataJSON();
    if (input.accessCode === "wrong") return route.fulfill({ status: 401, json: { message: "Incorrect access code" } });
    if (input.accessCode === "valid") unlocked = true;
    return route.fulfill({ json: { configured: true, requiresAccessCode: true, accessGranted: unlocked, limits: {
      sessionStartsUsed: 3, sessionDailyStartLimit: 3, globalStartsUsed: 3, globalDailyStartLimit: 10,
    } } });
  });
  await page.route("**/api/recipes", route => route.fulfill({ json: { recipes: [] } }));
  await page.route("**/api/conversations", route => route.fulfill({ json: { conversations: [] } }));
  await page.goto("/");
  const code = page.getByLabel("Demo access code", { exact: true });
  await expect(code).toBeFocused();
  await capture(page, "access");
  await code.fill("wrong");
  await code.press("Enter");
  await expect(page.getByText("Incorrect access code")).toBeVisible();
  await capture(page, "access-error");
  await code.fill("valid");
  await code.press("Enter");
  await expect(page.getByText(/Daily generation limit reached/)).toBeVisible();
  await capture(page, "quota");
  await page.getByLabel("Describe what you want to create").fill("Keep this draft");
  await expect(page.getByRole("button", { name: "Send prompt" })).toBeDisabled();
  await checkLayout(page);
});
