# The Dashboard on TanStack Start Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the dashboard page as a TanStack Start app (React rendered on the server, Router, Query, Form, server functions, Vite's dev server) with no change to how it looks or behaves.

**Architecture:** Everything that decides anything stays framework-free and tested with `node:test`: each source returns its panels as typed data, `pageModel()` gathers them, and `createRuntime()` holds the job queue, the timer and the activity log with one method per thing the page can ask for. Start is the thin edge: a route whose loader preloads the model, server functions that validate input with Zod and call the runtime, middleware for the host check, the token and the security headers. The Start app is built beside the old server and replaces it in the last PR.

**Tech Stack:** TanStack Start, Router, Query and Form; React 19 with the React Compiler; Vite with Nitro's Node output; Zod; Vitest browser mode (Chromium) for components; Playwright for the app; `node:test` for Node code; oxlint, oxfmt, TypeScript 7.

**Spec:** `docs/superpowers/specs/2026-11-30-react-page-design.md`

**Starts from:** `main` with the test split (`test: split every test file over 300 lines by feature`) merged. The test files named below are the split ones.

**API names:** the snippets follow the TanStack Start docs as read on 2026-11-30 (`createServerFn().validator().handler()`, `createMiddleware`, `createStart`, `createCsrfMiddleware`, `queryClient.query`, `setupRouterSsrQueryIntegration`). Where the installed version names something differently, use its name and note it in the commit.

## Global Constraints

- The CLI runs as plain TypeScript under Node 24. Nothing under `src/cli`, `src/core`, `src/sources`, `src/enrich` or `src/schedule` imports a `.tsx` file, a route, or anything from `@tanstack/*` or `react`.
- Browser code (`src/routes`, `src/components`, `src/state`) imports values from Node-side code only through server functions and `src/shared/` (modules that import nothing from Node). Everything else it takes from the Node side is `import type`.
- Packages. Dependencies: `react`, `react-dom`, `@tanstack/react-start`, `@tanstack/react-router`, `@tanstack/react-query`, `@tanstack/react-router-ssr-query`, `@tanstack/react-form`, `zod`. Dev dependencies: `vite`, `@vitejs/plugin-react`, `nitro`, `@rolldown/plugin-babel`, `babel-plugin-react-compiler`, `vitest`, `@vitest/browser-playwright`, `vitest-browser-react`, `playwright`, `@playwright/test`, `@tanstack/react-query-devtools`, `@tanstack/react-router-devtools`, `@types/react`, `@types/react-dom`. No others without the owner's OK. `pnpm-lock.yaml` stays out of git.
- The server listens on `127.0.0.1` only, in dev and in production.
- Every request must be addressed to host name `127.0.0.1` or `localhost`. Every server function that changes something requires the header `x-divination-token` to equal the token in the page's `<meta name="divination-token">`. Start's CSRF middleware stays on for server functions.
- The page's content security policy is `default-src 'none'; script-src 'self' 'nonce-<N>'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, with a fresh nonce per response, plus `x-content-type-options: nosniff`, `x-frame-options: DENY` and `cache-control: no-store`. Every inline script carries the nonce. If the installed Start cannot do that, stop and ask the owner; do not ship `'unsafe-inline'` for scripts.
- No `dangerouslySetInnerHTML` anywhere (`react/no-danger` is an error).
- Every date, time and "how long ago" in the model is a string made on the server. A component never calls `Date.now()`, `new Date()` or `Intl` to draw model content. The status line and the activity log are the only exceptions: they draw nothing on the server.
- Components keep today's class names, ids, element structure, and these attributes that the CSS selects on: `data-size`, `data-stale`, `data-state`, `data-stop`, `data-severity`, `data-enrich`, `data-feed`, `data-fix`, `data-copy-text`, `data-review-post`, and `data-theme` on `<html>`.
- Storage keys and formats are kept: `divination-theme` and `divination-folds` (a JSON array of `panelId:foldName`) in `localStorage`; `divination-view` and `divination-review` in `sessionStorage`. Every read and write is in a `try`; blocked storage falls back to defaults.
- A review is posted with `{ key, draft, event, message, summary?, notes: [{ index, text }] }`. The page never sends a file or a line. A review's words are never logged, in the server or the browser console.
- The Alerts panel keeps its markup, classes and behaviour.
- The old server, the old renderer and their tests are not edited before Task 21, except where a task says so. They stay green.
- Node tests are `*.test.ts` under `__test__/` (`node:test`). Component tests are `*.test.tsx` under `__test__/` (Vitest browser mode). App tests are `e2e/*.spec.ts` (Playwright). A test file over 300 lines is split as `<name>.<feature>.test.ts(x)` with shared set-up in `<name>.harness.ts(x)`.
- **The dev server is only ever started with `DIVINATION_FIXTURES=1`** by whoever carries out this plan. In that mode the app draws the invented sample page, never starts the timer and refuses every action. Running it against real data, and pressing Draft review, Rerun review, Fix, Post, Refresh now or Read now, is the owner's.
- Docs, tests and commit messages use invented names only (`acme/monolith`, `ABC-101`, `o/r`). No co-author line on commits. Pushing a branch or opening a PR waits for the owner's word at each PR boundary.
- After every task: `pnpm test`, `pnpm lint`, `pnpm typecheck` pass. At every PR boundary: `pnpm build` and `pnpm test:e2e` pass too.

## Review Focus

1. **A panel `kind` with no component** (a typo, a model newer than the page). Expect that section to say "could not draw this panel" and every other section to be drawn. Test in Task 13.
2. **Gathered text that looks like markup**, in the page and in the state Start embeds for hydration: `</script>`, `<!--`, a PR title with `<img onerror>`. Expect it to be text on the page and the page to hydrate clean. Tests in Task 12 (component) and Task 20 (the fixture page carries such a title).
3. **Blocked storage** (`localStorage` or `sessionStorage` throws). Expect the default theme, every fold open, review ticks kept until reload, and no error. Tests in Tasks 11 and 19.
4. **New data, or a server restart, while a review dialog is open or a review is on its way.** Expect nothing to change under the dialog, the ticks to survive, and a posted review never to be offered again. Tests in Tasks 10 and 19.
5. **Node-only code in the browser bundle.** Expect the built client assets to contain no `node:` import, no config and no secret-store code. Check in Task 9, repeated in Task 21.

## File Structure

```
vite.config.ts  vitest.config.ts  playwright.config.ts
e2e/                             Playwright specs, run against fixtures mode
src/router.tsx                   getRouter(): the router, the query client, the nonce
src/start.ts                     global middleware
src/routeTree.gen.ts             generated by Start; committed; not linted or formatted
src/routes/__root.tsx            the HTML document
src/routes/index.tsx             the dashboard: loader, search params
src/routes/api/activity.stream.ts  server route: the activity log as server-sent events
src/server/guard.ts              isOwnHost, pagePolicy, tokenMatches (pure)
src/server/runtime.ts            createRuntime(): jobs, timer, activity; no HTTP
src/server/runtime.server.ts     the one runtime of this process; fixtures mode
src/server/schemas.ts            Zod schemas for everything the page sends
src/server/middleware.ts         ownHostOnly, pageHeaders, withToken
src/server/dashboard.functions.ts  the server functions
src/shared/                      url.ts, favicon.ts, mascot.ts: pure, used on both sides
src/core/pipeline/types.ts       + PanelModel, Source.model
src/sources/models.ts            PanelBodies: kind -> body type; panel() helper
src/sources/<name>/model.ts      each source's panels as data
src/render/model.ts              PageModel, pageModel()   (moves to src/core/pipeline at the swap)
src/state/                       api.tsx  queries.ts  server.tsx  status-text.ts  theme.ts
                                 folds.ts  view-memory.ts  activity.ts
src/components/parts/            Link  Who  Tag  Reason  Tick  Fold  Accordion  SparkleButton
                                 CopyButton  PanelContext
src/components/shell/            Dashboard  Header  NeedsYouBadge  Mascot  AttentionPanel
                                 PanelSection  ErrorBoundary  RefreshOptions  ActivityLog
src/components/panels/           registry.tsx, calendar/, slack/, github/
src/components/__test__/harness.tsx   fakeApi, status(), model(), renderPage()
src/styles/app.css               imports today's CSS (split by feature in Task 22)
```

---

# PR 1: The Start scaffold (`cng/a-start-scaffold`)

### Task 1: A Start app that says hello, locked down

**Files:**
- Modify: `package.json`, `tsconfig.json`, `.oxlintrc.json`, `.oxfmtrc.json`, `.gitignore`
- Create: `vite.config.ts`, `src/router.tsx`, `src/start.ts`, `src/routes/__root.tsx`, `src/routes/index.tsx`, `src/server/guard.ts`, `src/server/middleware.ts`
- Test: `src/server/__test__/guard.test.ts`

**Interfaces:**
- Produces:

```ts
// src/server/guard.ts  (pure; no imports from Start)
/** True when the Host header names this machine: 127.0.0.1 or localhost, with any port. */
export function isOwnHost(host: string | null | undefined): boolean;
/** The page's content security policy, exactly as in Global Constraints. */
export function pagePolicy(nonce: string): string;
/** True when a token was sent and it is the page's. Never true for an empty token. */
export function tokenMatches(sent: string | null | undefined, token: string): boolean;

// src/server/middleware.ts
export const ownHostOnly;   // request middleware: 403 `{"error":"wrong host"}` unless isOwnHost
export const pageHeaders;   // request middleware: a fresh nonce for this request; on an HTML answer,
                            // the policy and the three other headers from Global Constraints

// src/router.tsx
export function getRouter();   // createRouter + QueryClient + setupRouterSsrQueryIntegration; the request's nonce given to the router
```

- [ ] **Step 1: Install (needs the owner's OK, given by approving this plan)**

```bash
pnpm add react react-dom @tanstack/react-start @tanstack/react-router @tanstack/react-query @tanstack/react-router-ssr-query @tanstack/react-form zod
```

```bash
pnpm add -D vite @vitejs/plugin-react nitro @rolldown/plugin-babel babel-plugin-react-compiler @tanstack/react-query-devtools @tanstack/react-router-devtools @types/react @types/react-dom
```

- [ ] **Step 2: Configure**

`vite.config.ts`:

```ts
import babel from "@rolldown/plugin-babel";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // Port 3000 until the swap; the old server keeps the configured port until then.
  server: { host: "127.0.0.1", port: 3000, strictPort: true },
  plugins: [tanstackStart(), nitro(), viteReact(), babel({ presets: [reactCompilerPreset()] })],
});
```

`package.json` scripts (the existing `start` and `divination` stay until Task 21):

```json
"dev": "vite dev",
"build": "vite build",
"serve:built": "HOST=127.0.0.1 PORT=3000 node .output/server/index.mjs"
```

`tsconfig.json`: `"module": "esnext"`, `"moduleResolution": "bundler"`, `"jsx": "react-jsx"`, `"lib": ["es2024", "dom", "dom.iterable"]`, `"types": ["node", "vite/client"]`, `"verbatimModuleSyntax": false` (Start's docs: it can leak server code into the browser bundle). Keep `allowImportingTsExtensions` and `erasableSyntaxOnly`. Add `vite.config.ts` to `include`.

`.oxlintrc.json`: add `"react"` and `"jsx-a11y"` to `plugins`; rules `"react/no-danger": "error"`, `"react/react-in-jsx-scope": "off"`, `"typescript/consistent-type-imports": "error"` (it does the job `verbatimModuleSyntax` did for the code Node runs directly); widen the test override to `**/__test__/**/*.{ts,tsx}`, `test/**/*.ts`, `e2e/**/*.ts`; an override for `src/{routes,components,state}/**` with `"env": { "browser": true }`; ignore `src/routeTree.gen.ts`, `.output/**`.

`.oxfmtrc.json` ignores: `src/routeTree.gen.ts`, `.output/**`. `.gitignore`: `.output/`, `.nitro/`, `.tanstack/`, `test-results/`, `playwright-report/`.

- [ ] **Step 3: Write the failing test**

```ts
// src/server/__test__/guard.test.ts
test("only this machine's own names are its host", () => {
  for (const host of ["127.0.0.1:3000", "localhost:3000", "localhost", "127.0.0.1"])
    assert.equal(isOwnHost(host), true, host);
  for (const host of ["evil.example:3000", "127.0.0.1.evil.example", "localhost.evil.example:3000", "", null, undefined])
    assert.equal(isOwnHost(host), false, String(host));
});
test("scripts run only from this server or with this response's nonce", () => {
  const policy = pagePolicy("abc123");
  assert.ok(policy.includes("script-src 'self' 'nonce-abc123'"));
  assert.ok(!/script-src[^;]*unsafe-inline/.test(policy));
  assert.ok(policy.startsWith("default-src 'none'"));
  assert.ok(policy.includes("frame-ancestors 'none'"));
});
test("a token must be sent and must be the page's", () => {
  assert.equal(tokenMatches("t0ken", "t0ken"), true);
  for (const sent of ["", "other", null, undefined]) assert.equal(tokenMatches(sent, "t0ken"), false);
  assert.equal(tokenMatches("", ""), false);
});
```

- [ ] **Step 4: Run it.** Run: `node --test src/server/__test__/guard.test.ts` Expected: FAIL, no `guard.ts`.

- [ ] **Step 5: Implement**

- `guard.ts` as specified. `tokenMatches` compares with `timingSafeEqual` over equal-length buffers.
- `src/routes/__root.tsx`: `createRootRoute` with `head` (charset, viewport, title "Divination") and the document `<html lang="en"><head><HeadContent /></head><body>{children}<Scripts /></body></html>`.
- `src/routes/index.tsx`: `createFileRoute("/")` whose component draws `<main><h1>Divination</h1></main>`.
- `src/router.tsx`: `getRouter()` as in the Query integration docs (`new QueryClient()`, `createRouter({ routeTree, context: { queryClient } })`, `setupRouterSsrQueryIntegration`). Query defaults: `networkMode: "always"`, `retry: false`.
- `src/start.ts`: `createStart(() => ({ requestMiddleware: [ownHostOnly, pageHeaders, createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" })] }))`. (As built: in the installed version the CSRF check is request middleware. `ownHostOnly` also refuses a connection whose remote address is not loopback, so a server started listening on more than `127.0.0.1` still answers only this machine.)
- The nonce: one per request, made in `pageHeaders`, given to the router so `Scripts` and Start's own inline scripts carry it. Find how the installed version does this (router `ssr.nonce` or its successor). Task 2's test is the acceptance.

- [ ] **Step 6: Verify**

Run: `pnpm test && pnpm lint && pnpm typecheck` Expected: PASS, the 799 existing tests still passing.
Run: `pnpm build` Expected: `.output/server/index.mjs` exists.
Run: `DIVINATION_FIXTURES=1 pnpm dev`, then `curl -si http://127.0.0.1:3000/ | head -20` Expected: `200`, the policy header with a nonce, `<h1>Divination</h1>` in the body. Then `curl -si -H "Host: evil.example:3000" http://127.0.0.1:3000/ | head -1` Expected: `403`. Stop the server.
Run: `lsof -nP -iTCP:3000 -sTCP:LISTEN` while it runs. Expected: bound to `127.0.0.1`, not `*`.

- [ ] **Step 7: Commit**

```bash
git add package.json tsconfig.json .oxlintrc.json .oxfmtrc.json .gitignore vite.config.ts src/router.tsx src/start.ts src/routeTree.gen.ts src/routes src/server/guard.ts src/server/middleware.ts src/server/__test__/guard.test.ts
git commit -m "build: a TanStack Start app beside the old server, locked to this machine"
```

### Task 2: The test rigs

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`, `playwright.config.ts`, `e2e/smoke.spec.ts`, `src/components/__test__/rig.test.tsx`

- [ ] **Step 1: Install (needs the owner's OK: the second command downloads Chromium, about 150 MB)**

```bash
pnpm add -D vitest @vitest/browser-playwright vitest-browser-react playwright @playwright/test
```

```bash
pnpm exec playwright install chromium
```

- [ ] **Step 2: Configure**

`vitest.config.ts` (its own file, so tests never load the Start plugin):

```ts
import viteReact from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [viteReact()],
  test: {
    include: ["src/**/__test__/*.test.tsx"],
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }] },
  },
});
```

`playwright.config.ts`: `testDir: "e2e"`, Chromium only, `use.baseURL: "http://127.0.0.1:3999"`, `webServer: { command: "pnpm dev --port 3999", env: { DIVINATION_FIXTURES: "1" }, url: "http://127.0.0.1:3999", reuseExistingServer: false }`.

Scripts:

```json
"test": "pnpm test:server && pnpm test:ui",
"test:server": "node --test \"src/**/__test__/*.test.ts\"",
"test:ui": "vitest run",
"test:e2e": "playwright test"
```

- [ ] **Step 3: Write the failing tests**

```ts
// e2e/smoke.spec.ts
test("the page is drawn on the server, hydrates clean and is locked down", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  const response = await page.goto("/");
  const html = await response!.text();
  expect(html).toContain("<h1>Divination</h1>");
  const headers = response!.headers();
  const nonce = /script-src 'self' 'nonce-([^']+)'/.exec(headers["content-security-policy"])?.[1];
  expect(nonce).toBeTruthy();
  const inline = html.match(/<script(?![^>]*\ssrc=)[^>]*>/g) ?? [];
  expect(inline.length).toBeGreaterThan(0);
  for (const tag of inline) expect(tag).toContain(`nonce="${nonce}"`);
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["cache-control"]).toBe("no-store");
  await page.waitForLoadState("networkidle");
  expect(problems).toEqual([]);
});
test("two visits get two nonces", async ({ request }) => {
  const policy = async () => (await request.get("/")).headers()["content-security-policy"];
  expect(await policy()).not.toBe(await policy());
});
test("a request under another host name is refused", async ({ request }) => {
  expect((await request.get("/", { headers: { host: "evil.example:3999" } })).status()).toBe(403);
});
```

```tsx
// src/components/__test__/rig.test.tsx
test("a component is drawn in a real browser, and a dialog opens as a modal", async () => {
  const screen = render(<dialog open={false}><button>hello</button></dialog>);
  (document.querySelector("dialog") as HTMLDialogElement).showModal();
  await expect.element(screen.getByRole("button", { name: "hello" })).toBeVisible();
});
```

- [ ] **Step 4: Run them.** Run: `pnpm test:ui && pnpm test:e2e` Expected: the rig test passes; the smoke spec passes if Task 1's nonce wiring is right. A script tag without the nonce, or a console error about the policy, is the failure to fix here.
- [ ] **Step 5: Commit**

```bash
git add package.json vitest.config.ts playwright.config.ts e2e src/components/__test__/rig.test.tsx
git commit -m "test: component tests in a real browser and app tests with Playwright"
```

**PR boundary.** Ask the owner before pushing or opening the PR.

---

# PR 2: The models (`cng/b-start-models`)

Each model task ports the decisions made in a `panel.ts` to a function that returns data. The HTML renderer and its tests are not touched; they go at the swap. No framework code in this PR.

### Task 3: `PanelModel` and the page model

**Files:**
- Modify: `src/core/pipeline/types.ts`, `src/render/page.ts` (import `PageEntry` from `model.ts`, re-export it), `src/render/html.ts` (re-export `safeUrl`)
- Create: `src/render/model.ts`, `src/shared/url.ts` (move `safeUrl`)
- Test: `src/render/__test__/model.sections.test.ts`, `model.needs-you.test.ts`, `model.header.test.ts`, `model.feeds.test.ts`

**Interfaces:**
- Produces, in `src/core/pipeline/types.ts`:

```ts
export interface PanelModel {
  id: string;
  title: string;
  tint: Tint;
  size?: "short" | "tall";
  /** Names the component that draws the body. `empty` and `blank` are drawn by the section itself. */
  kind: string;
  body: unknown;
}
// on Source<TData>:
model?(data: TData, view: View): PanelModel[];
```

- Produces, in `src/render/model.ts`:

```ts
export interface PageEntry { source: Source<any>; envelope: Envelope<any> }
export interface SectionModel {
  sourceId: string;
  /** "updated 09:12" or "never updated". */
  updated: string;
  stale: boolean;
  errors: string[];
  panel: PanelModel;
}
export interface FeedModel { id: string; title: string; /** "Timer: off" or "Timer: every 5 minutes". */ timer: string }
export interface PageModel {
  /** "Tuesday 24 November". */
  today: string;
  attention: AttentionItem[];
  staleAttention: AttentionItem[];
  sections: SectionModel[];
  feeds: FeedModel[];
}
export function pageModel(input: { view: View; entries: PageEntry[] }): PageModel;
export function pageModelFor(ctx: Context, sources: Source<any>[]): PageModel;   // from the saved envelopes
```

- [ ] **Step 1: Write the failing tests**

Port every case in `page.panels.test.ts` (11), `page.needs-you.test.ts` (6), the date-line cases of `page.header.test.ts` and `page.refresh-options.test.ts` (2): same name, same set-up, the assertion on the model field in place of the HTML. These fix the rules:

```ts
const DAY = 86_400_000;

test("what is ticked off no longer waits, and old items are folded away uncounted", () => {
  const old = (view.config.hideOlderThanDays + 1) * DAY;
  const source = fakeSource({
    attention: () => [item("a"), { ...item("b"), doneKey: "k" }, { ...item("c"), at: NOW - old }],
  });
  const model = pageModel({ view: { ...view, done: { k: NOW } }, entries: [{ source, envelope: ok({}) }] });
  assert.deepEqual(model.attention.map((it) => it.key), ["a"]);
  assert.deepEqual(model.staleAttention.map((it) => it.key), ["c"]);
});

test("a source with no data yet gets an empty panel", () => {
  const source = fakeSource({ id: "s", title: "S" });
  const [section] = pageModel({ view, entries: [{ source, envelope: { ...ok(null), collectedAt: 0 } }] }).sections;
  assert.deepEqual(section.panel, { id: "s", title: "S", tint: "lilac", kind: "empty", body: null });
  assert.equal(section.updated, "never updated");
  assert.equal(section.stale, true);
});

test("a source whose model throws shows the error, after the source's own, and the others are drawn", () => {
  const bad = fakeSource({ id: "bad", title: "Bad", model: () => { throw new Error("boom"); } });
  const good = fakeSource({ id: "good", model: () => [{ id: "g", title: "G", tint: "mint", kind: "x", body: 1 }] });
  const { sections } = pageModel({
    view,
    entries: [
      { source: bad, envelope: { ...ok({}), ok: false, error: "HTTP 500" } },
      { source: good, envelope: ok({}) },
    ],
  });
  assert.equal(sections[0].panel.kind, "blank");
  assert.deepEqual(sections[0].errors, ["HTTP 500", "could not draw this panel: boom"]);
  assert.equal(sections[1].panel.kind, "x");
});

test("the model is plain JSON: it survives a round trip unchanged", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(model)), model);
});
```

- [ ] **Step 2: Run them.** Run: `pnpm test:server` Expected: FAIL, `model.ts` does not exist.
- [ ] **Step 3: Implement `pageModel`.** The rules are the ones in `renderPage`, `sectionsFor`, `section`, `isStale`, `updatedText`, `attentionOf`, `dateLine` and `refreshOptions` in `page.ts`. A source with data but no `model` yet gets a `blank` panel and the error `could not draw this panel: not ported yet`. The feed's timer text is `Timer: off`, `Timer: every minute` or `Timer: every N minutes`.
- [ ] **Step 4: Verify.** Run: `pnpm test:server && pnpm lint && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the page as data"`

### Task 4: The calendar model

**Files:**
- Create: `src/sources/models.ts`, `src/sources/calendar/model.ts`
- Modify: `src/sources/calendar/index.ts` (`model: calendarModel`)
- Test: `src/sources/calendar/__test__/model.test.ts`

**Interfaces:**
- Produces, in `src/sources/models.ts` (grows by one line per kind in Tasks 5 to 7):

```ts
export interface PanelBodies { calendar: CalendarBody }
export type PanelKind = keyof PanelBodies;
export function panel<K extends PanelKind>(
  kind: K,
  head: Pick<PanelModel, "id" | "title" | "tint" | "size">,
  body: PanelBodies[K],
): PanelModel;
```

- Produces, in `calendar/model.ts`:

```ts
export interface CalendarEventRow {
  /** "10:00–10:30", in my time zone. */
  time: string;
  title: string;
  kind: "plain" | "block" | "optional";
  /** The block's name, or "optional". */
  tag?: string;
}
export interface CalendarBody {
  /** The date these are for (YYYY-MM-DD) when it is not today. */
  notToday?: string;
  headline: string;
  terrain: { width: 840; height: 170; path: string };
  allDay: string[];
  events: CalendarEventRow[];
  unsupported: string[];
}
export function calendarModel(data: CalendarData, view: View): PanelModel[];
```

- [ ] **Step 1: Write the failing test.** One test per branch of `calendarPanels`: a plain, a block and an optional event; all-day events listed apart; no timed events; data for another day sets `notToday`; unsupported titles carried; the head is `{ id: "today", title: "Today", tint: "butter", size: "short" }` with `kind: "calendar"`.

```ts
test("a meeting, a block and an optional meeting each say what they are", () => {
  const [panel] = calendarModel(day([meeting, block, optional]), view);
  assert.deepEqual((panel.body as CalendarBody).events.map((e) => [e.kind, e.tag]), [
    ["plain", undefined],
    ["block", block.block],
    ["optional", "optional"],
  ]);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, no `model.ts`.
- [ ] **Step 3: Implement** `calendarModel` from `calendarPanels`, moving `clockOn` with it.
- [ ] **Step 4: Verify.** Run: `pnpm test:server && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the calendar panel as data"`

### Task 5: The Slack models

**Files:**
- Create: `src/sources/slack/model.ts`
- Modify: `src/sources/models.ts`, `src/sources/slack/index.ts`
- Test: `src/sources/slack/__test__/model.threads.test.ts`, `model.alerts.test.ts` (reuse `panel.harness.ts`)

**Interfaces:**
- Consumes: `threadKey`, `threadDoneKey`, `alertDoneKey`, `tsMs`, `isShown` from `panel.ts` (they move into `model.ts` at the swap).
- Produces:

```ts
export interface ThreadRow {
  /** The summary, the excerpt or "(no text)", with emoji names already turned into emoji. */
  title: string;
  /** The Slack app link. */
  url: string;
  /** Where, who (not for a direct message), how many messages, why it needs me. */
  meta: string[];
  needsYou: boolean;
  doneKey: string;
  done: boolean;
}
export interface SlackThreadsBody {
  /** "Nothing new in Slack today." or "Nothing left in Slack today.", when one applies. */
  quiet?: string;
  /** Whether the Summarise threads button is offered. */
  summarise: boolean;
  groups: { name: string; threads: ThreadRow[] }[];
  done: ThreadRow[];
}
export interface AlertRow { count: number; title: string; url: string; state: string; doneKey: string; done: boolean }
export interface SlackAlertsBody {
  /** No alert channels are set up. */
  none: boolean;
  channels: { name: string; rows: AlertRow[] }[];
  /** Channels with no alerts today, as "#name". */
  quiet: string[];
  done: AlertRow[];
}
export function slackModel(data: SlackData, view: View): PanelModel[];
```

`PanelBodies` gains `"slack-threads": SlackThreadsBody` and `"slack-alerts": SlackAlertsBody`. Heads: `{ id: "slack", title: "Slack", tint: "mint" }` and `{ id: "alerts", title: "Alerts", tint: "lilac" }`.

- [ ] **Step 1: Write the failing tests.** Port every case in `panel.threads.test.ts` (11), `panel.items.test.ts` (3) and `panel.alerts.test.ts` (2): same name and set-up, the assertion on the body. Group order, the sort inside a group (needs-me first, then newest), the done list's order and the `summarise` rule are asserted on the arrays.
- [ ] **Step 2: Run them.** Expected: FAIL, no `model.ts`.
- [ ] **Step 3: Implement** `slackModel` from `slackPanel` and `alertsPanel`.
- [ ] **Step 4: Verify.** Run: `pnpm test:server && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the Slack and Alerts panels as data"`

### Task 6: The review queue model

**Files:**
- Create: `src/sources/github/model.ts`
- Modify: `src/sources/models.ts`, `src/sources/github/index.ts`
- Test: `src/sources/github/__test__/model.queue.test.ts`, `model.items.test.ts`, `model.draft.test.ts` (reuse `panel.harness.ts`)

**Interfaces:**
- Consumes: `CREW`, `NEEDS_YOU`, `prDoneKey`, `reviewKey` from `panel.ts`; `postedKey` from `review/post.ts`; `hashOf`; `when`.
- Produces:

```ts
export interface DraftModel {
  /** `hashOf` of the stored draft. Sent back with a post so the server can refuse a stale one. */
  fingerprint: string;
  verdict: string;
  summary: string;
  findings: { file: string; line: string; severity: string; comment: string }[];
  /** "Posted 10:42", or "" when it has not been. */
  posted: string;
}
export interface QueueItem {
  key: string;
  title: string;
  url: string;
  author: string;
  additions: number;
  deletions: number;
  ci: Ci;
  request: string;
  byCrew: boolean;
  /** The ranking's reasons that the marks do not already show, joined with ", ". */
  why: string;
  needsYou: boolean;
  /** Names this PR's draft to the server: `owner/repo#n@sha`. */
  reviewKey: string;
  draft?: DraftModel;
  doneKey: string;
  done: boolean;
}
export interface QueueBody {
  groups: { id: string; title: string; items: QueueItem[] }[];
  stale: QueueItem[];
  done: QueueItem[];
}
export function githubModel(data: GithubData, view: View): PanelModel[];
```

`additions` and `deletions` are 0 unless finite numbers; `ci` is `"none"` unless one of the four known values. `draft` is set only on an item that needs me and has a cached review that passes `asReview`. `PanelBodies` gains `"review-queue": QueueBody`. Head: `{ id: "prs", title: "Review queue", tint: "blush", size: "short" }`. Until Task 7, `githubModel` returns the queue panel only.

- [ ] **Step 1: Write the failing tests.** Port every case in `panel.queue.test.ts` (10), `panel.items.test.ts` (7), `panel.old.test.ts` (4) and the cases in `panel.dialog.test.ts` about what the draft holds (verdict, notes, fingerprint, posted). The rest of `panel.dialog.test.ts` is the dialog's and goes to Task 19. Add:

```ts
test("a draft that is not a review is left out, and the PR offers a first draft", () => {
  const body = queue(prs([needsMe]), { enrich: { "pr-review": { [reviewKey(needsMe)]: { verdict: 1 } } } });
  assert.equal(body.groups[0].items[0].draft, undefined);
});
test("counts and the CI word are checked, not trusted", () => {
  const item = queue(prs([{ ...needsMe, additions: "9" as never, ci: "weird" as never }])).groups[0].items[0];
  assert.deepEqual([item.additions, item.ci], [0, "none"]);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, no `model.ts`.
- [ ] **Step 3: Implement** `githubModel` from `githubPanels`, `item`, `meta` and `asReview`.
- [ ] **Step 4: Verify.** Run: `pnpm test:server && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the review queue as data"`

### Task 7: The My PRs model

**Files:**
- Create: `src/sources/github/mine.model.ts`
- Modify: `src/sources/models.ts`, `src/sources/github/model.ts`
- Test: `src/sources/github/__test__/mine.model.groups.test.ts`, `mine.model.items.test.ts`, `mine.model.fix.test.ts`

**Interfaces:**
- Consumes: `myDoneKey`, `openFixable` from `mine.panel.ts`; `tried` from `fix/rules.ts`.
- Produces:

```ts
export interface MyItem {
  key: string;
  title: string;
  url: string;
  additions: number;
  deletions: number;
  ci: Ci;
  /** "approved", "changes requested" or "". */
  verdict: string;
  why: string;
  needsYou: boolean;
  /** What the latest fix attempt did, as one line, or "". Times in it are already formatted. */
  fixNote: string;
  canFix: boolean;
  doneKey: string;
  done: boolean;
}
export interface MyPrsBody {
  /** `fixAll` is how many PRs the group's Fix all button covers; 0 means no button here. */
  groups: { on: Waits["on"]; title: string; items: MyItem[]; fixAll: number }[];
  stale: MyItem[];
  done: MyItem[];
}
export function myPrsModel(data: GithubData, view: View): PanelModel;
```

`PanelBodies` gains `"my-prs": MyPrsBody`. Head: `{ id: "my-prs", title: "My PRs", tint: "sky", size: "short" }`. `githubModel` returns `[queue, myPrsModel(data, view)]`.

- [ ] **Step 1: Write the failing tests.** Port every case in `mine.panel.groups.test.ts` (8), `mine.panel.items.test.ts` (4) and `mine.panel.fix.test.ts` (8). Fix all: at most one group has `fixAll > 0`, it is the last group Fix all covers, and its value is the number of PRs `openFixable` returns.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** from `myPrsPanel`, `item`, `meta`, `fixNote`, `when`.
- [ ] **Step 4: Verify.** Run: `pnpm test:server && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the My PRs panel as data"`

**PR boundary.** Ask the owner before pushing or opening the PR.

---

# PR 3: The runtime and the server functions (`cng/c-start-server`)

### Task 8: The runtime, out of the request handler

**Files:**
- Create: `src/server/runtime.ts`, `src/core/pipeline/changed.ts`
- Modify: `src/server/server.ts` (`createApp` becomes parsing and routing over a runtime), `src/server/feed.ts`, `src/cli/commands/tick.ts`, `src/cli/commands/enrich.ts`, `src/sources/github/fix/job.ts` (each `renderSite` call becomes `markChanged`), `src/core/platform/paths.ts`
- Test: `src/server/__test__/runtime.harness.ts` and `runtime.{live,enrich,done,reads,read-now,fix,review,stop}.test.ts`; `src/core/pipeline/__test__/changed.test.ts`

**Interfaces:**
- Produces:

```ts
// src/core/pipeline/changed.ts
/** Say that what the page shows has changed: touch `out/changed`. Until the swap it also redraws the old page file. */
export function markChanged(ctx: Context, sources: Source<any>[]): void;
/** When that last happened, in epoch ms; 0 if never. */
export function changedAt(ctx: Context): number;

// src/server/runtime.ts
export type Status = { /* today's status() shape */ changedAt: number };
export type Answer = { ok: true; status: Status } | { ok: false; code: 400 | 404 | 409; error: string };
export type PostAnswer =
  | { ok: true; comments: number; inBody: number }
  | { ok: false; code: 409 | 502; error: string };
export interface Runtime {
  status(): Status;
  view(): PageModel;
  /** The activity log: what `createActivity` returns today. */
  activity: Activity;
  setLive(on: boolean): Answer;
  refresh(): Answer;
  readNow(source: string): Answer;
  setReads(source: string, on: boolean): Answer;
  enrich(enricher: string, key: string, again: boolean): Answer;
  stopEnrich(): Answer;
  setDone(key: string, done: boolean): Answer;
  fix(key: string): Answer;
  stopFix(): Answer;
  postReview(request: PostRequest): Promise<PostAnswer>;
  /** A job, or a review on its way: what a shutdown waits for. */
  busy(): boolean;
  /** Start the timer if it was left on. */
  start(): void;
  /** Stop the timer without changing whether it is on. */
  close(): void;
}
export function createRuntime(
  base: Context,
  sources: Source<any>[],
  timers?: Timers,
  deps?: { fix?: typeof fixOne; post?: typeof postReview },
): Runtime;
```

Each method does what its route does today, after the route's own parsing: `setLive` is `/api/live`, `refresh` is `/api/tick`, `readNow` is `/api/feed`, `setReads` is `/api/reads`, `enrich` and `stopEnrich` are `/api/enrich` and `/api/enrich/stop`, `setDone` is `/api/done`, `fix` and `stopFix` are `/api/fix` and `/api/fix/stop`, `postReview` is `/api/review/post`. A refusal the route answers with a status code becomes `{ ok: false, code, error }` with the same code and words. The review's failure log line keeps its rule: the PR's key and GitHub's status only.

- [ ] **Step 1: Write the failing tests.** Copy `server.harness.ts` to `runtime.harness.ts`, building a runtime in place of an app. For each of `server.{live,enrich,done,reads,read-now,fix,review,stop}.test.ts`, port every case that is about what happens (not about HTTP): same name, `runtime.fix("o/r#1")` in place of `app.handle(post("/api/fix", { key: "o/r#1" }))`, the assertion on the `Answer`. Cases about method, token, host, body size and JSON parsing stay where they are. Add:

```ts
test("touching the stamp is what tells an open page to look again", () => {
  const before = runtime.status().changedAt;
  timers.advance(5);
  markChanged(ctx, sources);
  assert.ok(runtime.status().changedAt > before);
});
```

- [ ] **Step 2: Run them.** Run: `pnpm test:server` Expected: FAIL, no `runtime.ts`.
- [ ] **Step 3: Extract.** Move the state and the work out of `createApp` into `createRuntime`. `createApp(base, sources, token, timers, deps)` keeps its signature, builds a runtime, and keeps only: the host check, the route table, the method and token checks, body parsing and field validation, turning an `Answer` into a JSON response, the page route and the stream route.
- [ ] **Step 4: Verify.** Run: `pnpm test:server` Expected: PASS, including every existing `server.*.test.ts` unchanged. They are the proof the extraction changed nothing.
- [ ] **Step 5: Commit.** `git commit -am "refactor: the server's state and work as a runtime with no HTTP in it"`

### Task 9: Schemas, server functions, the token, the stream

**Files:**
- Create: `src/server/schemas.ts`, `src/server/runtime.server.ts`, `src/server/dashboard.functions.ts`, `src/routes/api/activity.stream.ts`
- Modify: `src/server/middleware.ts` (`withToken`), `src/start.ts`, `src/routes/__root.tsx` (the token meta)
- Test: `src/server/__test__/schemas.test.ts`, `runtime.fixtures.test.ts`, `e2e/token.spec.ts`

**Interfaces:**
- Consumes: `Runtime`, `Answer`, `PostAnswer` (Task 8); `tokenMatches` (Task 1); `pageModel`, `fixtureEntries`, `fixtureEnrich`.
- Produces:

```ts
// schemas.ts  (zod)
const field = z.string().min(1).max(300);
export const liveInput = z.object({ on: z.boolean() });
export const sourceInput = z.object({ source: field });
export const readsInput = z.object({ source: field, on: z.boolean() });
export const enrichInput = z.object({ enricher: field, key: field, again: z.boolean().optional() });
export const doneInput = z.object({ key: field, done: z.boolean() });
export const fixInput = z.object({ key: z.string().regex(/^(?:all|[\w.-]+\/[\w.-]+#\d{1,9})$/) });
export const reviewInput;   // { key, draft, event: COMMENT|APPROVE|REQUEST_CHANGES, message, summary?, notes: [{ index: int >= 0, text }] }: the limits `parsePost` enforces today

// runtime.server.ts
/** The one runtime of this process, kept on globalThis so hot reload never makes a second. The fixture runtime when DIVINATION_FIXTURES=1. */
export function runtime(): Runtime;
/** This process's page token: random, made once. */
export function pageToken(): string;
/** Draws the sample page; paused; every action answers { ok: false, code: 409, error: "fixtures mode: nothing is done" }. */
export function fixtureRuntime(now: () => number): Runtime;

// middleware.ts
export const withToken;   // function middleware. client: sends x-divination-token from the page's meta tag. server: refuses with 403 unless tokenMatches.

// dashboard.functions.ts  (GET unless marked; every POST has .middleware([withToken]) and a .validator)
export const getPageToken;   // -> string
export const getStatus;      // -> Status
export const getView;        // -> PageModel
export const setLive;        // POST liveInput   -> Answer
export const refresh;        // POST             -> Answer
export const readNow;        // POST sourceInput -> Answer
export const setReads;       // POST readsInput  -> Answer
export const enrich;         // POST enrichInput -> Answer
export const stopEnrich;     // POST             -> Answer
export const setDone;        // POST doneInput   -> Answer
export const fix;            // POST fixInput    -> Answer
export const stopFix;        // POST             -> Answer
export const postReview;     // POST reviewInput -> PostAnswer
```

Carried over from the review of PR 1, to settle here now that there are server functions and a non-HTML route to test them against:
- `pageHeaders` sets the policy only on `text/html`. Set the policy and `x-frame-options` on every response, with a test on the stream route's headers.
- `pageHeaders` mutates the response's headers, which throws on an immutable response (`Response.redirect()`, a passed-through `fetch`). Copy the response when its headers cannot be set.
- `getGlobalStartContext()` in `src/router.tsx` throws outside a request (the reviewer read a path where a server function's `redirect` builds a router after the context has gone). Catch it and return no nonce.

A server function holds nothing but `runtime().method(...)`. The stream route's `GET` answers `text/event-stream` with what `/api/activity/stream` sends today (`event: line` with an id, `event: more`), resuming from `Last-Event-ID`, and unsubscribes when the request is aborted. The root route's loader calls `getPageToken()` and its `head` writes `<meta name="divination-token">`. The timer starts when the server starts, not on the first visit: the server entry evaluates `runtime.server.ts` and calls `runtime().start()`.

- [ ] **Step 1: Write the failing tests**

```ts
// schemas.test.ts: port the field-validation cases of server.requests.test.ts and the
// refused cases of review/__test__/post.refused.test.ts that are about the request's shape
test("a fix names one PR or all of them, and nothing else", () => {
  for (const key of ["all", "acme/monolith#12"]) assert.equal(fixInput.safeParse({ key }).success, true);
  for (const key of ["", "acme/monolith", "acme/monolith#", "../x#1", "all ", "a/b#1; rm -rf"])
    assert.equal(fixInput.safeParse({ key }).success, false, key);
});
test("a review names notes by index and carries no file or line", () => {
  const parsed = reviewInput.parse({ key: "o/r#1@abc", draft: "h", event: "COMMENT", message: "", notes: [{ index: 0, text: "t", file: "x.ts", line: 3 }] });
  assert.deepEqual(Object.keys(parsed.notes[0]).sort(), ["index", "text"]);
});

// runtime.fixtures.test.ts
test("fixtures mode draws the sample page, stays paused and does nothing", () => {
  const runtime = fixtureRuntime(() => NOW);
  assert.ok(runtime.view().sections.length > 0);
  assert.equal(runtime.status().live, false);
  for (const answer of [runtime.refresh(), runtime.fix("all"), runtime.setLive(true), runtime.setDone("k", true)])
    assert.deepEqual(answer, { ok: false, code: 409, error: "fixtures mode: nothing is done" });
});
```

```ts
// e2e/token.spec.ts
test("the page carries this server's token: 24 random bytes as hex", async ({ page }) => {
  await page.goto("/");
  const token = await page.locator('meta[name="divination-token"]').getAttribute("content");
  expect(token).toMatch(/^[0-9a-f]{48}$/);
});
test("the activity log streams as server-sent events", async ({ page }) => {
  await page.goto("/");
  const type = await page.evaluate(async () => {
    const abort = new AbortController();
    const res = await fetch("/api/activity/stream", { signal: abort.signal });
    abort.abort(); // a stream never ends by itself
    return res.headers.get("content-type");
  });
  expect(type).toContain("text/event-stream");
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, the modules do not exist.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm test:e2e` Expected: PASS. Run: `pnpm build && grep -rlE "node:(fs|child_process|crypto)|secret-store|loadConfig" .output/public | wc -l` Expected: `0`.
- [ ] **Step 5: Commit.** `git commit -am "feat: server functions over the runtime, behind the host check and the token"`

**PR boundary.** Ask the owner before pushing or opening the PR.

---

# PR 4: State and shell (`cng/d-start-shell`)

### Task 10: The API context, the queries, the server hook

**Files:**
- Create: `src/state/api.tsx`, `src/state/queries.ts`, `src/state/status-text.ts`, `src/state/server.tsx`, `src/components/__test__/harness.tsx`
- Test: `src/state/__test__/status-text.test.tsx`, `server.poll.test.tsx`, `server.press.test.tsx`

**Interfaces:**
- Consumes: the server functions (Task 9); `Status`, `Answer`, `PostAnswer`, `PageModel`, `PostRequest` (types).
- Produces:

```ts
// api.tsx
export interface Api {
  getStatus(): Promise<Status>;
  getView(): Promise<PageModel>;
  setLive(on: boolean): Promise<Answer>;
  refresh(): Promise<Answer>;
  readNow(source: string): Promise<Answer>;
  setReads(source: string, on: boolean): Promise<Answer>;
  enrich(enricher: string, key: string, again: boolean): Promise<Answer>;
  stopEnrich(): Promise<Answer>;
  setDone(key: string, done: boolean): Promise<Answer>;
  fix(key: string): Promise<Answer>;
  stopFix(): Promise<Answer>;
  postReview(request: PostRequest): Promise<PostAnswer>;
}
/** The server functions as an Api. A call the server refused (a wrong token is 403) resolves to { ok: false, code, error }; a call that got no answer rejects. */
export const serverApi: Api;
export function ApiProvider(props: { api: Api; children: ReactNode }): ReactNode;
export function useApi(): Api;

// queries.ts
export const statusQuery;   // queryOptions: key ["status"], refetchInterval 1000 while data.job else 3000, refetchIntervalInBackground: true
export const viewQuery;     // queryOptions: key ["view"], staleTime: Infinity
// both take their queryFn from an Api: statusQuery(api), viewQuery(api)

// status-text.ts
export function clock(ms: number, withSeconds?: boolean): string;
export function breakdown(sources: Status["sources"]): string;
/** The status line. "" before the first answer; "server not running" when offline; `note` wins when set. */
export function statusText(status: Status | null, online: boolean, note: string | null): string;

// server.tsx
export interface Pending { id: string; since: number | null }
export interface Server {
  online: boolean;
  status: Status | null;
  busy: boolean;
  note: string | null;
  pending: Pending | null;
  /** Run an action; true when the server took it. 409 -> note "busy, try again in a moment"; another refusal -> "the server said no (N)"; no answer -> offline. */
  act(action: (api: Api) => Promise<Answer>): Promise<boolean>;
  /** `act`, with `id` marked pending until the job it started is over. Does nothing while something is pending. */
  press(id: string, action: (api: Api) => Promise<Answer>): Promise<boolean>;
  /** While a hold is out, a new model and a reload both wait. Returns the release. */
  hold(): () => void;
}
export function ServerProvider(props: { reload?: () => void; children: ReactNode }): ReactNode;
export function useServer(): Server;
export function useModel(): PageModel;   // useSuspenseQuery(viewQuery(api)).data

// harness.tsx
export function status(over?: Partial<Status>): Status;      // paused, nothing running, changedAt 1, startedAt 1
export function model(over?: Partial<PageModel>): PageModel; // an empty page
export interface FakeApi extends Api {
  calls: { name: keyof Api; args: unknown[] }[];
  /** Change what the server answers from now on. "down" makes every call reject. */
  set(next: { status?: Status | "down"; view?: PageModel; answer?: Answer; posted?: PostAnswer }): void;
}
export function fakeApi(start?: { status?: Status | "down"; view?: PageModel }): FakeApi;
/** Draws `ui` inside a QueryClientProvider, an ApiProvider over a fake and a ServerProvider, with fake timers, after the first poll. */
export function renderPage(
  ui: ReactNode,
  start?: { status?: Status | "down"; view?: PageModel },
): Promise<{ screen: RenderResult; api: FakeApi; reloads(): number; advance(ms: number): Promise<void> }>;
```

How it works: `status` is `useQuery(statusQuery(api))`; an action is a `useMutation` whose success writes the answer's status into the `["status"]` cache. When `status.changedAt` moves, `["view"]` is invalidated; when `status.startedAt` moves, the page reloads; both wait while a hold is out. `pending` clears when no job is running and `status.lastJob?.finishedAt` differs from `pending.since`. A successful poll clears `note`.

- [ ] **Step 1: Write the failing tests**

Port every case in `app.status.test.ts` (10): the status-line wording goes to `status-text.test.tsx` as plain function calls, the rest to `server.poll.test.tsx`. Port the "pressed button waits for its job" cases of `app.enrich.test.ts` to `server.press.test.tsx`. These are new or changed:

```tsx
test("changed data brings a new model without a reload", async () => {
  const page = await renderPage(<Today />, { view: model({ today: "Sunday 22 November" }) });
  page.api.set({ status: status({ changedAt: 2 }), view: model({ today: "Monday 23 November" }) });
  await page.advance(3000);
  await expect.element(page.screen.getByText("Monday 23 November")).toBeVisible();
  expect(page.reloads()).toBe(0);
});
test("a restarted server reloads the page, because its token is no longer good", async () => {
  const page = await renderPage(<Today />);
  page.api.set({ status: status({ startedAt: 2 }) });
  await page.advance(3000);
  expect(page.reloads()).toBe(1);
});
test("a new model and a reload both wait while something holds the page", async () => {
  const page = await renderPage(<><Today /><Holder /></>);   // Holder holds on mount, releases on its button
  page.api.set({ status: status({ changedAt: 2, startedAt: 2 }), view: model({ today: "later" }) });
  await page.advance(3000);
  await expect.element(page.screen.getByText("later")).not.toBeInTheDocument();
  expect(page.reloads()).toBe(0);
  await page.screen.getByRole("button", { name: "release" }).click();
  await page.advance(0);
  expect(page.reloads()).toBe(1);
});
test("the page keeps asking in a background tab, so the tab's icon stays true", () => {
  expect(statusQuery(fakeApi()).refetchIntervalInBackground).toBe(true);
});
```

`<Today />` draws `useModel().today`.

- [ ] **Step 2: Run them.** Run: `pnpm test:ui` Expected: FAIL, the modules do not exist.
- [ ] **Step 3: Implement.** The rules are `show`, `showOffline`, `poll`, `act`, `breakdown`, `clock` and `seconds` in `app.js`. `reload` defaults to `() => location.reload()`.
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm lint && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git add src/state src/components && git commit -m "feat: the page's connection to its server, on TanStack Query"`

### Task 11: Theme, folds, keeping my place

**Files:**
- Create: `src/state/theme.ts`, `src/state/folds.ts`, `src/state/view-memory.ts`
- Modify: `src/routes/__root.tsx` (the theme is applied by an inline script in `<head>`, with the nonce, before anything is drawn), `src/state/server.tsx` (reload remembers the view first)
- Test: `src/state/__test__/theme.test.tsx`, `folds.test.tsx`, `view-memory.test.tsx`

**Interfaces:**
- Produces:

```ts
// theme.ts
export type Theme = "auto" | "light" | "dark";
export const LABELS: Record<Theme, string>;        // "◐ Auto", "☀ Light", "☾ Dark"
export function savedTheme(): Theme;
export function applyTheme(theme: Theme): void;     // sets or removes data-theme on <html>
export function useTheme(): { theme: Theme; next(): void };   // "auto" on the server and until mounted
/** The script the document runs in <head>: the body of savedTheme + applyTheme, as text. */
export const THEME_SCRIPT: string;

// folds.ts
export function shutFolds(): string[];
/** For a <details>: open unless I shut it. Shut ones are shut in a layout effect, before paint. */
export function useFold(id: string): { open: boolean; onToggle(event: { currentTarget: HTMLDetailsElement }): void };

// view-memory.ts
export function rememberView(): void;   // scroll of each .panel-body and which details.stale are open
export function restoreView(): void;
```

Open dialogs are no longer remembered here: they are in the address bar (Task 13).

- [ ] **Step 1: Write the failing tests.** Port every case in `app.theme.test.ts` (5), `app.folds.test.ts` (4) and the scroll and accordion case of `app.view.test.ts`. Add:

```tsx
test("blocked storage leaves the theme on auto and every fold open", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  expect(savedTheme()).toBe("auto");
  expect(shutFolds()).toEqual([]);
});
test("a fold that is not on the page today keeps the state I left it in", async () => {
  localStorage.setItem("divination-folds", JSON.stringify(["prs:waiting"]));
  // toggle the fold "slack:General" shut
  expect(JSON.parse(localStorage.getItem("divination-folds")!)).toEqual(["prs:waiting", "slack:General"]);
});
test("the script in the head and the hook agree on what is saved", () => {
  localStorage.setItem("divination-theme", "dark");
  new Function(THEME_SCRIPT)();
  expect(document.documentElement.dataset.theme).toBe("dark");
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** from `savedTheme`, `applyTheme`, `shutFolds`, `restoreFolds`, `foldToggled`, `rememberView`, `restoreView` in `app.js`.
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm typecheck && pnpm test:e2e` Expected: PASS (the smoke spec proves the theme script carries the nonce).
- [ ] **Step 5: Commit.** `git commit -am "feat: theme, folds and view memory as hooks"`

### Task 12: The small parts

**Files:**
- Create: `src/components/parts/PanelContext.tsx`, `Link.tsx`, `Who.tsx`, `Tag.tsx`, `Reason.tsx`, `Tick.tsx`, `Fold.tsx`, `Accordion.tsx`, `SparkleButton.tsx`, `CopyButton.tsx`
- Test: `src/components/parts/__test__/link.test.tsx`, `tick.test.tsx`, `fold.test.tsx`, `sparkle.test.tsx`, `copy.test.tsx`

**Interfaces:**
- Consumes: `useServer` (Task 10), `useFold` (Task 11), `safeUrl` from `src/shared/url.ts`.
- Produces (markup as in `html.ts`, `done.ts`, `fold.ts`, `old.ts`):

```tsx
export function PanelProvider(props: { id: string; children: ReactNode }): ReactNode;
export function usePanelId(): string;
export function Link(props: { text: string; url: unknown }): ReactNode;   // plain text when the URL is not safe
export function Who(props: { name: string }): ReactNode;                  // <strong class="who">
export function Tag(props: { text: string; crew?: boolean }): ReactNode;  // <span class="tag [crew]">
export function Reason(props: { item: AttentionItem }): ReactNode;        // parts when it has them, else reason
export function Tick(props: { doneKey: string; done: boolean }): ReactNode;
export function Fold(props: { name: string; heading: ReactNode; children: ReactNode }): ReactNode;
export function StaleAccordion(props: { count: number; children: ReactNode }): ReactNode;  // "Expand for stale tasks · N"
export function DoneAccordion(props: { count: number; children: ReactNode }): ReactNode;   // "Done · N"
export function SparkleButton(props: { enricher: string; itemKey: string; label: string; again?: boolean }): ReactNode;
export function CopyButton(props: { text: string | (() => string); label: string; className?: string }): ReactNode;
```

`Tick`: disabled when offline, and from the press until the model changes; calls `setDone(key, !done)`; re-enabled if the server refuses. `SparkleButton`: its job is `enrich:<enricher>:<itemKey>`; while that job runs it is the Stop button (`data-stop`, "Stop", then "Stopping…" and disabled once pressed, calls `stopEnrich`); while pending it says "Asking Claude…"; otherwise its label, disabled when offline, busy or anything is pending; a press calls `enrich(enricher, itemKey, again)`. `CopyButton` says "Copied" or "Copy failed" for 1500 ms.

- [ ] **Step 1: Write the failing tests.** Port every case in `html.test.ts` (5, the link ones as `Link` renders), `done.test.ts` (3), `app.ticks.test.ts` (3), `app.enrich.test.ts` (the ones not taken by Task 10), `app.copy.test.ts` (1). Add:

```tsx
test("markup in gathered text is drawn as text", async () => {
  const screen = render(<Link text={'<img src=x onerror="alert(1)">'} url="https://git.example.com/o/r/pull/1" />);
  expect(document.querySelector("img")).toBeNull();
  await expect.element(screen.getByRole("link")).toHaveTextContent('<img src=x onerror="alert(1)">');
});
test("an address that is not https or a Slack app link is not made a link", async () => {
  const screen = render(<Link text="t" url="javascript:alert(1)" />);
  await expect.element(screen.getByRole("link")).not.toBeInTheDocument();
});
test("a web link opens in a new tab with no handle back; a Slack app link does not open a tab", ...);
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm lint && pnpm typecheck` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the page's small parts as components"`

### Task 13: The document, the dashboard route, the shell

**Files:**
- Create: `src/components/shell/Dashboard.tsx`, `Header.tsx`, `NeedsYouBadge.tsx`, `Mascot.tsx`, `AttentionPanel.tsx`, `PanelSection.tsx`, `ErrorBoundary.tsx`, `RefreshOptions.tsx`, `src/components/panels/registry.tsx`, `src/styles/app.css`, `src/shared/favicon.ts` (moved from `src/render/`; the old page imports it from there), `src/shared/mascot.ts` (`mascotMood`, moved likewise)
- Modify: `src/routes/__root.tsx`, `src/routes/index.tsx`
- Test: `src/components/shell/__test__/header.test.tsx`, `needs-you.test.tsx`, `section.test.tsx`, `refresh-options.test.tsx`; `e2e/page.spec.ts`

**Interfaces:**
- Consumes: Tasks 9 to 12.
- Produces:

```tsx
// routes/index.tsx
const search = z.object({
  dialog: z.enum(["log", "options"]).optional(),
  /** The review key of the open review dialog. */
  review: z.string().optional(),
});
export const Route = createFileRoute("/")({
  validateSearch: search,
  loader: ({ context }) => context.queryClient.query(viewQuery(serverApi)),
  component: DashboardRoute,   // reads the search, passes open flags and a navigate-based onOpen/onClose down
});

// components/shell/Dashboard.tsx
export interface Dialogs {
  log: boolean;
  options: boolean;
  review: string | undefined;
  open(next: { dialog?: "log" | "options"; review?: string }): void;   // navigate, replace: false
  close(): void;                                                         // navigate to no dialog, replace: true
}
export function Dashboard(props: { dialogs: Dialogs }): ReactNode;

// components/panels/registry.tsx: complete only after Task 18; `Partial` until then
export const PANELS: Partial<{ [K in PanelKind]: (props: { body: PanelBodies[K] }) => ReactNode }>;
```

`__root.tsx`: `<head>` gets the token meta, the favicon (`faviconHref` of the count, kept true by an effect), the theme script, and the stylesheet (`import appCss from "../styles/app.css?url"` as a `links` entry). The root component wraps `<Outlet />` in `ApiProvider` (over `serverApi`) and `ServerProvider`. Query and Router devtools are drawn only when `import.meta.env.DEV`, after mount.

`Dashboard` draws, as direct children of `<body>` and in today's order: `<header>` (controls, masthead, needs-you badge), `<main>` (the attention panel, then one `PanelSection` per section), the activity log dialog (Task 14; a placeholder `<dialog id="activity-log">` until then), the refresh options dialog. `PanelSection` draws the section's head, its errors, and the body: "No data yet" for `empty`, nothing for `blank`, the registry's component for a known kind, and for an unknown kind the line `could not draw this panel: nothing draws "<kind>"`. Each body is inside an `ErrorBoundary` that shows `could not draw this panel` in a `source-error` paragraph.

`styles/app.css` imports the three existing files in the order the old page inlines them (`base.css`, `panels.css`, `tokens.css` from `src/render/theme/`).

- [ ] **Step 1: Write the failing tests.** Port every case in `page.header.test.ts` about the drawn header, `mascot.test.ts` (6) and `app.refresh-options.test.ts` (6). Add:

```tsx
test("a panel nothing draws says so, and the others are drawn", async () => {
  const page = await renderPage(<Dashboard dialogs={closed} />, {
    view: model({ sections: [section({ kind: "mystery" }), section({ kind: "empty", id: "b" })] }),
  });
  await expect.element(page.screen.getByText('could not draw this panel: nothing draws "mystery"')).toBeVisible();
  await expect.element(page.screen.getByText("No data yet")).toBeVisible();
});
test("a panel whose component throws shows the error line and the page stays up", ...);
test("a stale section is marked dozing and says when it was updated", ...);
test("the tab icon follows the count", ...);
```

```ts
// e2e/page.spec.ts
test("the sample page is drawn before any script runs", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Needs you" })).toBeVisible();
});
test("a press without the page's token is refused before anything else", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() =>
    document.querySelector('meta[name="divination-token"]')!.setAttribute("content", "wrong"),
  );
  const refused = page.waitForResponse((r) => r.request().method() === "POST" && r.status() === 403);
  await page.getByRole("button", { name: /^(Pause|Start)$/ }).click();
  await refused;
  await expect(page.locator("#live-status")).toHaveText("the server said no (403)");
});
test("a dialog is in the address bar: a reload brings it back and Back closes it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Refresh options" }).click();
  await expect(page).toHaveURL(/dialog=options/);
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Refresh options" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Refresh options" })).toBeHidden();
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** from `renderPage`, `section`, `attentionPanel`, `attentionList`, `why`, `needsYouBadge`, `refreshOptions` in `page.ts` and `mascotSvg` in `mascot.ts`. The refresh options' switches and Read now buttons take their state from `status.feeds` and `busy`; a switch the server refuses goes back.
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm test:e2e` Expected: PASS. Run `DIVINATION_FIXTURES=1 pnpm dev` and compare `http://127.0.0.1:3000/` with the old sample page (`node bin/divination.ts render --fixtures`, opened as a file): header, mascot, Needs you panel and each panel's frame match in light and dark; each body says nothing draws its kind; the theme button cycles; the console is clean.
- [ ] **Step 5: Commit.** `git commit -am "feat: the document, the dashboard route and the page shell"`

### Task 14: The activity log

**Files:**
- Create: `src/state/activity.ts`, `src/components/shell/ActivityLog.tsx`
- Modify: `src/components/shell/Dashboard.tsx`, `Header.tsx` (the status button opens it; the pop shows `breakdown`)
- Test: `src/state/__test__/activity.test.tsx`, `src/components/shell/__test__/activity-log.test.tsx`

**Interfaces:**
- Produces:

```ts
export interface LogLine { id: number; at: number; level?: string; text: string }
export const LOG_MAX = 300;
export function mergeLine(entries: LogLine[], line: LogLine): LogLine[];   // replace by id, append if newer, drop the oldest past LOG_MAX
export function appendMore(entries: LogLine[], more: { id: number; text: string }): LogLine[];
export function formatLog(entries: LogLine[]): string;                     // time, "! " for an error, detail lines indented 10
export function ActivityLog(props: { open: boolean; onClose(): void; stream?: (url: string) => EventSource }): ReactNode;
```

The dialog follows `/api/activity/stream` only while open, draws at most once a frame, stays on the newest line unless I have scrolled up, and shows "connecting…", "● live", "reconnecting…" or "not connected" in `#activity-live`.

- [ ] **Step 1: Write the failing tests.** Port every case in `app.activity.test.ts` (11): the line and text rules as calls to the three functions, the rest against the component with a fake stream passed as `stream`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** from `drawLog`, `followLog`, `stopFollowing`, `openLog` in `app.js`.
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm typecheck && pnpm test:e2e` Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: the activity log, fed by a server route"`

**PR boundary.** Ask the owner before pushing or opening the PR.

---

# PR 5: The panels (`cng/e-start-panels`)

Every panel task ends with the same check: `DIVINATION_FIXTURES=1 pnpm dev`, and compare that panel with the old sample page (`render --fixtures`, opened as a file) in light and in dark. Same text, same order, same spacing and colours.

### Task 15: The calendar panel

**Files:** Create `src/components/panels/calendar/CalendarPanel.tsx`; modify `registry.tsx`; test `src/components/panels/calendar/__test__/calendar.test.tsx`.

**Interfaces:** Consumes `CalendarBody`. Produces `CalendarPanel(props: { body: CalendarBody }): ReactNode`, registered as `calendar`.

- [ ] **Step 1: Write the failing test**

```tsx
test("the day is drawn in order: the note, the headline, the hills, all-day, the meetings, what was not understood", () => {
  render(<CalendarPanel body={body} />);   // one of each
  const order = [...document.body.querySelectorAll("p, svg, ul")].map((el) => el.getAttribute("class"));
  expect(order).toEqual(["quiet", "headline", "terrain", "all-day", "events", "quiet"]);
});
test("an optional meeting and a block carry their class and their lozenge", ...);
test("a day with no meetings says so", ...);                 // "No meetings today."
test("the hills are labelled for a screen reader", ...);     // role="img", "The shape of the day"
```

- [ ] **Step 2: Run it.** Expected: FAIL. - [ ] **Step 3: Implement** from `calendarPanels` and `row`. - [ ] **Step 4: Verify** (tests, then the comparison). - [ ] **Step 5: Commit.** `git commit -am "feat: the calendar panel in React"`

### Task 16: The Slack and Alerts panels

**Files:** Create `src/components/panels/slack/SlackPanel.tsx`, `AlertsPanel.tsx`; modify `registry.tsx`; test `src/components/panels/slack/__test__/slack.test.tsx`, `alerts.test.tsx`.

**Interfaces:** Consumes `SlackThreadsBody`, `SlackAlertsBody`, `Fold`, `DoneAccordion`, `Tick`, `Link`, `SparkleButton`. Produces `SlackPanel`, `AlertsPanel`, registered as `slack-threads` and `slack-alerts`.

The Summarise threads button is `<SparkleButton enricher="slack-summary" itemKey="all" label="Summarise threads" />`. `AlertsPanel` reproduces `alertsPanel` and `alertRow` element for element: `h4.conv`, `ul.alert-rows`, `li.alert.state-<state>`, `span.times`, `span.state`, the closing "Quiet today:" line, the Done accordion.

- [ ] **Step 1: Write the failing tests.** One per branch: quiet line; groups folded under their names; a thread that needs me has `needs-you`; meta joined with " · "; done threads in the accordion with their ticks set; the Summarise button only when `summarise`; alerts: no channels, rows with count and state, quiet channels, done rows.
- [ ] **Step 2: Run them.** Expected: FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4: Verify** (the Alerts panel must be indistinguishable from today's). - [ ] **Step 5: Commit.** `git commit -am "feat: the Slack and Alerts panels in React"`

### Task 17: The review queue panel

**Files:** Create `src/components/panels/github/Marks.tsx`, `QueuePanel.tsx`, `ReviewDraft.tsx`; modify `registry.tsx`; test `src/components/panels/github/__test__/queue.test.tsx`, `marks.test.tsx`.

**Interfaces:**
- Consumes: `QueueBody`, `QueueItem`, `DraftModel`.
- Produces: `CiMark(props: { ci: Ci })`, `SizeMark(props: { additions: number; deletions: number })`, `QueuePanel(props: { body: QueueBody })` registered as `review-queue`, `ReviewDraft(props: { draft: DraftModel })` (the folded `details.review` with each finding and its Copy comment button).

An item that needs me with no draft gets `<SparkleButton enricher="pr-review" itemKey={reviewKey} label="Draft review" />`. With a draft it gets the folded draft, an Open review button (wired in Task 19), `<SparkleButton … label="Rerun review" again />`, and the `posted` line when there is one. A group's heading is `<title> · <count>`. "No reviews waiting." when all three lists are empty.

- [ ] **Step 1: Write the failing tests.** One per branch above, plus the marks (`CI ✓` with class `ci-pass`, `+1,234` and `−56` with thousands separators).
- [ ] **Step 2: Run them.** Expected: FAIL. - [ ] **Step 3: Implement** from `githubPanels`, `item`, `meta`, `reviewHtml`, `marks.ts`. - [ ] **Step 4: Verify.** - [ ] **Step 5: Commit.** `git commit -am "feat: the review queue in React"`

### Task 18: The My PRs panel and Fix

**Files:** Create `src/components/panels/github/MyPrsPanel.tsx`, `FixButton.tsx`; modify `registry.tsx` (drop the `Partial`: every kind now has a component); test `src/components/panels/github/__test__/my-prs.test.tsx`, `fix.test.tsx`.

**Interfaces:**
- Consumes: `MyPrsBody`, `useServer`.
- Produces: `MyPrsPanel(props: { body: MyPrsBody })` registered as `my-prs`; `FixButton(props: { prKey: string } | { all: number })`.

`FixButton` for one PR: "Fix", `data-fix=<key>`; pressed: "Fixing…", calls `fix(key)`; disabled when offline, busy or anything is pending. For all: "Fix all", `data-fix="all"`, title `Fixes N PRs, one at a time`, calls `fix("all")`; while the job `fix:all` runs it is the stop button: "Stop after this one" (calls `stopFix`), then "Stopping after this one…" and disabled once `status.fix.stopping`.

- [ ] **Step 1: Write the failing tests.** Port every case in `app.fix.test.ts` (7) against `FixButton`; one test per branch of the panel (groups, the fix note, Fix all under the right heading, stale and done accordions, "No open PRs of yours.").
- [ ] **Step 2: Run them.** Expected: FAIL. - [ ] **Step 3: Implement.** - [ ] **Step 4: Verify.** - [ ] **Step 5: Commit.** `git commit -am "feat: the My PRs panel and Fix in React"`

### Task 19: The review dialog, as a TanStack Form

**Files:** Create `src/components/panels/github/review-state.ts`, `ReviewDialog.tsx`; modify `QueuePanel.tsx` and `Dashboard.tsx` (Open review sets `?review=<key>`; the dialog whose key is in the address bar is open); test `src/components/panels/github/__test__/review-state.test.tsx`, `review-dialog.post.test.tsx`, `review-dialog.keep.test.tsx`; `e2e/review.spec.ts`.

**Interfaces:**
- Consumes: `DraftModel`, `QueueItem`, `useServer` (`online`, `hold`), `useApi().postReview`, `useForm` from `@tanstack/react-form`.
- Produces:

```ts
export type ReviewEvent = "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
export interface Pick { pick: string; on: boolean; text: string }   // pick is "summary" or a note's index as a string
/** The form's values. */
export interface ReviewValues { picks: Pick[]; event: ReviewEvent; message: string }
export function freshValues(draft: DraftModel): ReviewValues;        // nothing ticked, COMMENT, no message, each text as drafted
export function toRequest(key: string, draft: DraftModel, values: ReviewValues): PostRequest;   // only what is ticked and not blank
export function postLabel(request: PostRequest): string;             // "Post · Comment", "Post 2 comments · Approve"
export function hasSomething(request: PostRequest): boolean;         // a note, a message, the summary, or APPROVE
export function postedText(answer: { comments: number; inBody: number }): string;
export function keep(key: string, fingerprint: string, values: ReviewValues | null): void;   // sessionStorage; null drops it
export function kept(key: string, fingerprint: string, fresh: ReviewValues): ReviewValues;   // only for the very draft it was kept for
export function ReviewDialog(props: { item: QueueItem; draft: DraftModel; open: boolean; onClose(): void }): ReactNode;
```

Rules, all from `app.js` and `dialogHtml`:
- The dialog is `dialog.review-dialog` with the same inner structure, `autocomplete="off"` on every box, and Comment selected whatever the draft's verdict.
- One `useForm` with `defaultValues: freshValues(draft)`; after mount the kept values are put back with `form.reset`. Each note is a `form.Field` pair (`picks[i].on`, `picks[i].text`); the Post button's label and disabled state come from `form.Subscribe` over `toRequest`.
- The values are kept in `sessionStorage` on every change, keyed by review key with the draft's fingerprint; what was kept for another fingerprint is ignored.
- While it is open, and while a post is on its way, it holds the page (`hold()`).
- Post: `onSubmit` calls `postReview(toRequest(...))`, once only. The kept values are dropped as it is sent, not when it is answered. `ok` shows `postedText`; code 403 shows "Not posted: this page is out of date. Close the review and open it again; your ticks are kept." and keeps the values again; another refusal shows `Not posted: <error>`; no answer shows "The server did not answer, so the review may or may not have been posted. Check the PR before pressing Post again." and keeps the values again.
- The Post button is disabled when offline, while posting, once posted, or when `hasSomething` is false.
- The Copy button on a note copies the text as it reads now.
- Nothing here logs.

- [ ] **Step 1: Write the failing tests.** Port every case in `app.review-post.test.ts` (9), `app.review-keep.test.ts` (11) and the dialog cases of `panel.dialog.test.ts`. The pure rules go to `review-state.test.tsx` as function calls. Add:

```tsx
test("what is sent names notes by index and never carries a file or a line", () => {
  const request = toRequest("o/r#1@abc", draft, { ...freshValues(draft), picks: tickAll(draft) });
  expect(Object.keys(request).sort()).toEqual(["draft", "event", "key", "message", "notes", "summary"]);
  expect(request.notes.every((n) => Object.keys(n).sort().join() === "index,text")).toBe(true);
});
test("blocked storage keeps the ticks until the page reloads and raises nothing", ...);
test("a rerun draft opens clean: what was kept for the old one is ignored", ...);
test("a review that was posted is not offered again after a reload", ...);
```

```ts
// e2e/review.spec.ts  (fixtures mode refuses the post, which is the point)
test("a review opens from its PR, keeps my ticks across a reload, and fixtures mode posts nothing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open review" }).first().click();
  await expect(page).toHaveURL(/review=/);
  await page.getByRole("checkbox").first().check();
  await page.reload();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await page.getByRole("button", { name: /^Post/ }).click();
  await expect(page.getByRole("status")).toContainText("Not posted: fixtures mode: nothing is done");
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify.** Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm test:e2e` Expected: PASS. Compare an open dialog with the old sample page's in light and dark.
- [ ] **Step 5: Commit.** `git commit -am "feat: the review dialog as a TanStack Form"`

**PR boundary.** Ask the owner before pushing or opening the PR.

---

# PR 6: The swap (`cng/f-start-swap`)

### Task 20: The parity gate

**Files:** Modify `test/fixtures/page/entries.ts` (one PR title becomes `Escape </script><!-- in titles <img src=x onerror=alert(1)>`); test `e2e/parity.spec.ts`.

- [ ] **Step 1: Write the test**

```ts
test("the whole sample page hydrates clean, markup-like text and all", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Escape </script><!-- in titles <img src=x onerror=alert(1)>")).toBeVisible();
  expect(await page.locator("img").count()).toBe(0);
  expect(problems).toEqual([]);
});
test("every panel of the sample page is drawn by a component", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/could not draw this panel/)).toHaveCount(0);
});
```

- [ ] **Step 2: Run it.** Run: `pnpm test:e2e` Expected: PASS. A hydration error here is a real mismatch: find the component that draws differently on the server and fix it there.
- [ ] **Step 3: Compare the pages.** The old sample page (as a file) and `DIVINATION_FIXTURES=1 pnpm dev`, at desktop width and phone width, in light and in dark. Screenshot each pair. List every difference; fix each or name it to the owner.
- [ ] **Step 4: Commit.** `git commit -am "test: the sample page hydrates clean"`

**Stop here.** Show the owner the screenshots. The owner runs `pnpm dev` against real data and presses the real buttons (the first Fix and the first Post through the new server are theirs) before the swap goes ahead.

### Task 21: Swap the servers and delete the old one

**Files:**
- Modify: `vite.config.ts` (the port from `loadConfig`), `package.json`, `src/cli/main.ts`, `src/cli/commands/serve.ts`, `src/core/pipeline/types.ts`, `src/core/pipeline/changed.ts`, `src/core/platform/paths.ts`, each source's `index.ts` and model files, `test/helpers.ts`, every test that calls `.panels(`
- Move: `src/render/model.ts` to `src/core/pipeline/model.ts`; `isOld` to `src/core/pipeline/old.ts`; `isDone` to `src/core/pipeline/done.ts`; `whenIdle` to `src/server/idle.ts`
- Delete: `src/render/` (all of it), `src/server/server.ts`, `src/server/supervise.ts`, `src/cli/commands/render.ts`, each source's `panel.ts` / `mine.panel.ts` / `marks.ts`, and their tests

**Interfaces:**
- `Source.model` is required; `Source.panels` and the `Panel` type are gone. `markChanged` only touches the stamp. `paths.site` is gone.
- `divination serve` runs the built server: it sets `HOST=127.0.0.1` and `PORT` from the config, imports `.output/server/index.mjs` (or says `the app is not built: run pnpm build`), and on SIGTERM waits with `whenIdle(() => runtime().busy())` before exiting (the launcher and the built server reach the same runtime through `globalThis`). `--no-watch` is gone. Scripts: `"start": "node bin/divination.ts serve"`; `serve:built` is removed.
- Found in PR 1: Nitro's built server stops "gracefully" with a 5-second limit, and listens wherever `HOST` says (all interfaces when it is unset). The launcher must own both: it sets the host itself and never lets a fix or a post be cut off at 5 seconds (Nitro's server entry takes `hostname` and `gracefulShutdown` options). Add a test that `serve` refuses a `HOST` that is not loopback.
- The key helpers move beside their models: `threadKey`, `threadDoneKey`, `alertDoneKey`, `tsMs`, `isShown` to `slack/model.ts`; `CREW`, `NEEDS_YOU`, `prDoneKey`, `reviewKey` to `github/model.ts`; `myDoneKey`, `openFixable` to `github/mine.model.ts`.

- [ ] **Step 1: Account for every old test.** For each `test(` in the files to be deleted, name the new test that covers it. Write the list of any with no counterpart, and why, for the PR description. Add a test for each that should have one. The six cases of `server.page.test.ts` and the HTTP cases of `server.requests.test.ts` map to `guard.test.ts`, `schemas.test.ts`, `e2e/smoke.spec.ts` and `e2e/token.spec.ts`.
- [ ] **Step 2: Change the tests that stay.** Tests that call `.panels(` call `.model(`. Add a `serve` test: with no `.output`, it prints `the app is not built: run pnpm build` and returns 1.
- [ ] **Step 3: Run them.** Expected: FAIL where the old code is still referenced.
- [ ] **Step 4: Swap and delete.**
- [ ] **Step 5: Verify.** Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm test:e2e` Expected: PASS. Run: `grep -rnE "\besc\(|\.panels\(|renderSite|supervise|client/app\.js" src test` Expected: no matches. Run: `grep -rlE "node:(fs|child_process|crypto)|secret-store|loadConfig" .output/public | wc -l` Expected: `0`. Run: `DIVINATION_FIXTURES=1 node bin/divination.ts serve`, then `lsof -nP -iTCP -sTCP:LISTEN | grep node` Expected: bound to `127.0.0.1` on the configured port; the sample page is served. Stop it.
- [ ] **Step 6: Commit.** `git add -A && git commit -m "feat: the dashboard is the TanStack Start app"`

### Task 22: Styles by feature, and the docs

**Files:**
- Move: the three old stylesheets into `src/styles/` as `tokens.css`, `base.css`, `header.css`, `panel.css`, `items.css`, `calendar.css`, `slack.css`, `alerts.css`, `github.css`, `review-dialog.css`, `activity.css`, `refresh-options.css`; `app.css` imports them
- Modify: `README.md`, `docs/adding-a-source.md`
- Test: `src/styles/__test__/styles.test.ts` (the three cases of `page.styles.test.ts`, reading every file `app.css` imports)

- [ ] **Step 1: Port the three style tests.** Run: `pnpm test:server` Expected: FAIL until the files exist.
- [ ] **Step 2: Move the rules.** A pure move: no rule is edited, and `app.css` imports in an order that keeps the cascade.
- [ ] **Step 3: Verify.** Run: `pnpm test && pnpm lint && pnpm test:e2e` Expected: PASS. Screenshot the sample page before and after the move, light and dark, desktop and phone: no difference.
- [ ] **Step 4: Docs.** `README.md`: `pnpm dev`, `pnpm build`, `pnpm start`; the three test commands; fixtures mode; how the page is made (model, loader, server render, hydrate, queries, server functions); what restarting does and does not pick up. `docs/adding-a-source.md`: a source's `model()`, its body type in `src/sources/models.ts`, its component and registry entry, where each kind of test goes.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "refactor: styles split by feature; docs for the Start app"`

**PR boundary.** Ask the owner before pushing or opening the PR.
