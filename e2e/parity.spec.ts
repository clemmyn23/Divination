import { expect, test } from "@playwright/test";

const MARKUP = "Escape </script><!-- in titles <img src=x onerror=alert(1)>";

test("the whole sample page hydrates clean, markup-like text and all", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(String(error)));
  let alerted = false;
  page.on("dialog", (dialog) => {
    alerted = true;
    void dialog.dismiss();
  });

  await page.goto("/");
  await expect(page.locator("#live-toggle")).toBeEnabled();
  await page.waitForLoadState("networkidle");

  // The title is in the page twice (what needs me, and the queue), as text both times.
  await expect(page.getByText(MARKUP, { exact: true })).toHaveCount(2);
  expect(await page.locator("img").count()).toBe(0);
  expect(alerted).toBe(false);
  expect(problems).toEqual([]);
});

test("the server's markup already holds that title as text, before any script runs", async ({
  request,
}) => {
  const html = await (await request.get("/")).text();
  expect(html).toContain(
    "Escape &lt;/script&gt;&lt;!-- in titles &lt;img src=x onerror=alert(1)&gt;",
  );
  expect(html).not.toContain("<img src=x");
  // What Start embeds for the browser to take over from must not let it close a script either.
  expect(html).not.toContain("Escape </script>");
});

test("every panel of the sample page is drawn by a component", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#attention h2")).toHaveText("Needs you");
  await expect(page.getByText(/could not draw this panel/)).toHaveCount(0);
  await expect(page.locator("main > section.panel")).toHaveCount(5);
  expect(
    await page.locator("main > *").evaluateAll((panels) => panels.map((panel) => panel.id)),
  ).toEqual(["attention", "today", "prs", "my-prs", "slack", "alerts"]);
});
