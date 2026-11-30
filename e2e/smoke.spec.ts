import { expect, test } from "@playwright/test";

test("the page is drawn on the server, hydrates clean and is locked down", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(String(error)));

  const response = await page.goto("/");
  const html = await response!.text();
  expect(html).toContain("<h1>Divination</h1>");

  const headers = response!.headers();
  const policy = headers["content-security-policy"];
  const nonce = /script-src 'self' 'nonce-([^']+)'/.exec(policy)?.[1];
  expect(nonce).toBeTruthy();
  expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
  const inline = html.match(/<script(?![^>]*\ssrc=)[^>]*>/g) ?? [];
  expect(inline.length).toBeGreaterThan(0);
  for (const tag of inline) expect(tag).toContain(`nonce="${nonce}"`);

  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cache-control"]).toBe("no-store");

  await expect(page.getByRole("heading", { name: "Divination" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(problems).toEqual([]);
});

test("two visits get two nonces", async ({ request }) => {
  const policy = async () => (await request.get("/")).headers()["content-security-policy"];
  expect(await policy()).not.toBe(await policy());
});

test("a request under another host name is refused", async ({ request }) => {
  const response = await request.get("/", { headers: { host: "evil.example:3999" } });
  expect(response.status()).toBe(403);
  expect(await response.text()).not.toContain("Divination");
});
