import { expect, test } from "@playwright/test";

test.describe("FRAME studio UI", () => {
  test("empty state renders cleanly, starter drafts without auto-spending, and no overflow", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "What's your next frame?" })).toBeVisible();
    await expect(page.getByText("Server configuration required")).toBeVisible();

    // Starter prompt drafts into composer without sending
    const starter = page.getByRole("button", { name: /Product photograph/i });
    await starter.click();

    const composer = page.getByLabel("Describe what you want to create");
    await expect(composer).toHaveValue(/handmade blue ceramic mug/i);

    // Send stays disabled when FAL_KEY is not configured
    await expect(page.getByRole("button", { name: "Send prompt" })).toBeDisabled();

    // Check no horizontal overflow on current viewport
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });

  test("mobile history drawer opens and closes via Escape", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Mobile drawer test");
    await page.goto("/");

    const menuButton = page.getByRole("button", { name: "Open conversation history" });
    await expect(menuButton).toBeVisible();
    await menuButton.click();

    const dialog = page.getByRole("dialog", { name: "Conversation history" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("No conversations yet.")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("320px narrow viewport has no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "What's your next frame?" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });
});

test("composer and both starter controls fit all six reference widths", async ({ page, isMobile }) => {
  await page.goto("/");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of isMobile ? [320, 375, 390] : [768, 1024, 1440]) {
    const height = width === 320 ? 640 : width <= 390 ? 812 : 900;
    await page.setViewportSize({ width, height });
    await expect(page.getByText("Server configuration required")).toBeVisible();
    await expect(page.getByRole("button", { name: /Product photograph/i })).toBeInViewport();
    await expect(page.getByRole("button", { name: /Editorial poster/i })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Send prompt" })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => [...document.querySelectorAll("main, main > div, textarea")].every(
      el => el.clientWidth >= el.scrollWidth - 1))).toBe(true);
    if (process.env.CAPTURE_WORKSPACE === "1") {
      await page.screenshot({ path: `/tmp/frame${width}.png` });
    }
  }
});
