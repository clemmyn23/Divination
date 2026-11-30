import { expect, test } from "@playwright/test";

test("the page is drawn on the server, hydrates clean and is locked down", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push(message.text());
    }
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
  for (const tag of inline) {
    expect(tag).toContain(`nonce="${nonce}"`);
  }

  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cache-control"]).toBe("no-store");

  await expect(page.getByRole("heading", { name: "Divination" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  // React has taken the server's markup over: a hydrated element carries its fibre.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(document.querySelector("h1")!).some((key) => key.startsWith("__reactFiber")),
      ),
    )
    .toBe(true);
  expect(problems).toEqual([]);
});

test("two visits get two nonces", async ({ request }) => {
  const policy = async () => (await request.get("/")).headers()["content-security-policy"];
  expect(await policy()).not.toBe(await policy());
});

// The dev server has a host check of its own, which lets any IP address through. Asking
// under an address is what reaches ours, and its answer is what tells the two apart.
test("a request under another host is refused by the app's own check", async ({ request }) => {
  const response = await request.get("/", { headers: { host: "10.0.0.1:3999" } });
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({ error: "wrong host" });
});

test("a request under another host name is refused", async ({ request }) => {
  const response = await request.get("/", { headers: { host: "evil.example:3999" } });
  expect(response.status()).toBe(403);
  expect(await response.text()).not.toContain("Divination");
});
