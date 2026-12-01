import { type Page, expect, test } from "@playwright/test";

/** Open the page and wait until it has taken over from the server's markup and heard from the server. */
async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator("#live-toggle")).toBeEnabled();
}

test("the sample page is drawn before any script runs", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Needs you" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  await expect(page.locator("#needs-you")).toContainText("need");
  await context.close();
});

test("the page takes over and hears from its server: fixtures mode is paused", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#live-status")).toHaveText("paused");
  await expect(page.locator("#live-toggle")).toHaveText("Start");
  await expect(page.locator("#live-toggle")).toBeEnabled();
});

test("a press carries the page's token, and fixtures mode does nothing with it", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#live-toggle")).toBeEnabled();
  await page.locator("#live-toggle").click();
  // The token was right, so the server got as far as its runtime, which refuses in this mode.
  await expect(page.locator("#live-status")).toHaveText("busy, try again in a moment");
});

test("a press without the page's token is refused before anything else", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#live-toggle")).toBeEnabled();
  await page.evaluate(() =>
    document.querySelector('meta[name="divination-token"]')!.setAttribute("content", "wrong"),
  );
  await page.locator("#live-toggle").click();
  await expect(page.locator("#live-status")).toHaveText("the server said no (403)");
});

test("a dialog is in the address bar: a reload brings it back and Back closes it", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Refresh options" }).click();
  await expect(page).toHaveURL(/dialog=options/);
  const dialog = page.locator("#refresh-options");
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
});

test("closing a dialog with its button or with Escape takes it out of the address bar", async ({
  page,
}) => {
  await open(page, "/?dialog=options");
  const dialog = page.locator("#refresh-options");
  await expect(dialog).toBeVisible();
  await page.locator("#refresh-options-close").click();
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/dialog=/);

  await open(page, "/?dialog=options");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/dialog=/);
});

test("an address that names no real dialog still opens the page", async ({ page }) => {
  await page.goto("/?dialog=nonsense&review=" + "x".repeat(400));
  await expect(page.getByRole("heading", { name: "Needs you" })).toBeVisible();
});

test("the theme button cycles, and the choice is in force before the next load draws anything", async ({
  page,
}) => {
  await open(page);
  const toggle = page.locator("#theme-toggle");
  await expect(toggle).toHaveText("◐ Auto");
  await toggle.click();
  await toggle.click();
  await expect(toggle).toHaveText("☾ Dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload({ waitUntil: "commit" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveText("☾ Dark");
});

test("the status opens the activity log, which follows the server's stream", async ({ page }) => {
  await open(page);
  await page.locator("#live-status").click();
  await expect(page).toHaveURL(/dialog=log/);
  await expect(page.locator("#activity-log")).toBeVisible();
  await expect(page.locator("#activity-live")).toHaveText("● live");
  await expect(page.locator("#activity-lines")).toContainText("fixtures mode");
  await page.locator("#activity-close").click();
  await expect(page.locator("#activity-log")).toBeHidden();
});
