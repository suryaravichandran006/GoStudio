import { expect, test } from "@playwright/test";

test.describe("FRAME Version 2 workflows", () => {
  test("studio generation controls open, track active count, and reset cleanly", async ({ page }) => {
    await page.goto("/");

    const controlsBtn = page.getByRole("button", { name: "Studio generation controls" });
    await controlsBtn.click();

    await expect(page.getByRole("heading", { name: "Studio Controls" })).toBeVisible();
    await page.getByLabel("Aspect ratio").selectOption("16:9");
    await page.getByLabel("Resolution").selectOption("1080p");
    await page.getByLabel("Review plan before generating").check();

    await expect(page.getByText("3 active")).toBeVisible();
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByText("active")).toBeHidden();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Studio Controls" })).toBeHidden();

    // Ensure no horizontal overflow with 5 intent tabs + controls icon
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(noOverflow).toBe(true);
  });

  test("local account creation, sign-out, and sign-in sync conversations cleanly", async ({ page, isMobile }) => {
    test.skip(isMobile, "Desktop account flow (covered across shared routes)");
    const email = `maya-${Date.now()}@studio.example`;

    await page.goto("/");
    await page.locator("aside").getByRole("button", { name: /Account \/ sync/i }).click();
    const dialog = page.getByRole("dialog", { name: "Studio account" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Display name").fill("Maya Rao");
    await dialog.getByLabel("Email").fill(email);
    await dialog.getByLabel("Password").fill("strong-pass-123");
    await dialog.getByRole("button", { name: "Create local account" }).click();

    await expect(dialog).toBeHidden();
    await expect(page.locator("aside").getByText("Signed in as Maya Rao")).toBeVisible();

    // Sign out
    await page.locator("aside").getByRole("button", { name: /Account & data/i }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByText("Account / sync")).toBeVisible();

    // Sign back in
    await page.locator("aside").getByRole("button", { name: /Account \/ sync/i }).click();
    await page.getByRole("tab", { name: "Sign in" }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("strong-pass-123");
    await page.getByRole("button", { name: "Sign in" }).last().click();
    await expect(page.locator("aside").getByText("Signed in as Maya Rao")).toBeVisible();
  });

  test("share review link works read-only across contexts with comments and revoke", async ({ page, browser, baseURL, isMobile }) => {
    test.skip(isMobile, "Desktop share flow");
    await page.goto("/");
    // Ensure session exists then create a real local conversation via API
    await page.evaluate(() => fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
    const created = await page.evaluate(async () => {
      const r = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Autumn campaign review" }),
      });
      return r.json();
    });
    const convId = created.conversation.localId;

    await page.goto(`/chat/${convId}`);
    await expect(page.getByRole("heading", { name: "Autumn campaign review" })).toBeVisible();
    await page.getByRole("button", { name: "Share conversation for review" }).click();
    await page.getByRole("button", { name: "Create read-only review link" }).click();

    const shareUrl = await page.getByLabel("Shareable review URL").inputValue();
    expect(shareUrl).toContain("/share/");

    // Open in completely fresh unauthenticated reviewer browser context
    const reviewer = await browser.newContext({ baseURL });
    const revPage = await reviewer.newPage();
    await revPage.goto(shareUrl);
    await expect(revPage.getByRole("heading", { name: "Autumn campaign review" })).toBeVisible();
    await revPage.getByLabel("Your name").fill("Art Director");
    await revPage.getByLabel("Review comment").fill("Warm palette looks super cohesive.");
    await revPage.getByRole("button", { name: "Post note" }).click();
    await expect(revPage.getByText("Warm palette looks super cohesive.")).toBeVisible();

    // Revoke link as owner and confirm reviewer loses access
    await page.getByRole("button", { name: "Revoke link" }).click();
    await revPage.reload();
    await expect(revPage.getByRole("heading", { name: "Link unavailable" })).toBeVisible();
    await reviewer.close();
  });
});
