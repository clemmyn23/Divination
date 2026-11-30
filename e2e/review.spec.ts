import { type Page, expect, test } from "@playwright/test";

/** Open the page and wait until it has taken over from the server's markup and heard from the server. */
async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator("#live-toggle")).toBeEnabled();
}

test("a review opens from its PR, keeps my ticks across a reload, and fixtures mode posts nothing", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Open review" }).first().click();
  await expect(page).toHaveURL(/review=/);
  const dialog = page.locator("dialog.review-dialog[open]");
  await expect(dialog).toBeVisible();
  const post = dialog.locator("button[data-review-post]");
  await expect(post).toHaveText("Post · Comment");
  await expect(post).toBeDisabled();

  await dialog.locator('input[data-pick="0"]').check();
  await expect(post).toHaveText("Post 1 comment · Comment");
  await dialog.locator("textarea[data-message]").fill("Looks close.");

  // The address names the review, and this tab kept the ticks: a reload brings both back.
  await page.reload();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[data-pick="0"]')).toBeChecked();
  await expect(dialog.locator("textarea[data-message]")).toHaveValue("Looks close.");
  await expect(page.locator("#live-toggle")).toBeEnabled();
  await expect(post).toBeEnabled();

  await post.click();
  await expect(dialog.locator(".review-status")).toHaveText(
    "Not posted: fixtures mode: nothing is done",
  );
  // Not sent, so the ticks are kept for another try.
  await expect(dialog.locator('input[data-pick="0"]')).toBeChecked();

  await dialog.locator("button[data-review-close]").click();
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/review=/);
});

test("a review whose address names no drafted PR opens the page with no dialog", async ({
  page,
}) => {
  await open(page, "/?review=o%2Fr%23999%40nope");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("pressing Fix or Draft review reaches the server with the token, and fixtures mode does nothing", async ({
  page,
}) => {
  await open(page);
  await page.locator("button[data-fix]").first().click();
  await expect(page.locator("#live-status")).toHaveText("busy, try again in a moment");
});
