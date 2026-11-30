import { expect, test } from "@playwright/test";

test("the page carries this server's token: 24 random bytes as hex", async ({ page }) => {
  await page.goto("/");
  const token = await page.locator('meta[name="divination-token"]').getAttribute("content");
  expect(token).toMatch(/^[0-9a-f]{48}$/);
});

test("the activity log streams as server-sent events, locked down like every other answer", async ({
  page,
}) => {
  await page.goto("/");
  const seen = await page.evaluate(async () => {
    const abort = new AbortController();
    const response = await fetch("/api/activity/stream", { signal: abort.signal });
    const reader = response.body!.getReader();
    let text = "";
    // A stream never ends by itself: read until the first line of the log has arrived.
    while (!text.includes("event: line")) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      text += new TextDecoder().decode(value);
    }
    abort.abort();
    return {
      type: response.headers.get("content-type"),
      policy: response.headers.get("content-security-policy"),
      sniff: response.headers.get("x-content-type-options"),
      text,
    };
  });
  expect(seen.type).toContain("text/event-stream");
  expect(seen.policy).toContain("default-src 'none'");
  expect(seen.sniff).toBe("nosniff");
  expect(seen.text).toContain("fixtures mode");
});

test("a page that does not exist is locked down too", async ({ request }) => {
  const response = await request.get("/no-such-page");
  expect(response.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(response.headers()["x-frame-options"]).toBe("DENY");
});

test("a request that carries more than the server reads is refused", async ({ request }) => {
  const response = await request.post("/", { data: "x".repeat(260_000), failOnStatusCode: false });
  expect(response.status()).toBe(413);
  expect(await response.json()).toEqual({ error: "too much to read" });
});

test("a page that reconnects to the log is sent only what it has not seen", async ({ page }) => {
  await page.goto("/");
  const text = await page.evaluate(async () => {
    const abort = new AbortController();
    const response = await fetch("/api/activity/stream", {
      headers: { "Last-Event-ID": "1" },
      signal: abort.signal,
    });
    const reader = response.body!.getReader();
    const { value } = await reader.read();
    setTimeout(() => abort.abort(), 300);
    let rest = "";
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) {
          break;
        }
        rest += new TextDecoder().decode(next.value);
      }
    } catch {
      // Cut off on purpose: nothing more came in the meantime.
    }
    return new TextDecoder().decode(value) + rest;
  });
  expect(text).toContain(": connected");
  expect(text).not.toContain("event: line");
});
