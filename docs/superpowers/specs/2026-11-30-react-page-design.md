# The dashboard on TanStack Start: design

## Why

The page is drawn by string templates (`src/render/page.ts`, four source `panel.ts` files)
and driven by one 861-line script (`src/render/client/app.js`) that finds elements by
selector and patches them. The server is a hand-written request handler with its own
file watcher and restart supervisor.

The owner writes front-end code for a living and wants this project to look like what the
industry ships today, so that working on it keeps their skills current: React rendered on
the server, a routing library, typed server calls, a real dev server. The look of the
dashboard is not to change.

## Goals

- The app is a TanStack Start app: file routes, server-side rendering with hydration,
  server functions in place of the hand-written `/api/*` routes, Vite's dev server with
  hot reload.
- The rest of the TanStack suite where it does a real job: Router for the route and its
  search params, Query for everything fetched from the server, Form for the review dialog.
- Input to the server is validated with Zod schemas.
- The React Compiler is on.
- Components are tested in a real browser (Vitest browser mode); the whole app is tested
  end to end with Playwright against invented data.
- **The page looks and behaves as it does today.** Matching the current page is the test
  for the swap.

## Not goals

- No redesign, no new CSS framework, no component library. Class names, element structure
  and CSS rules are kept.
- No change to what the sources gather, to the CLI commands that gather it (`collect`,
  `tick`, `enrich`, `fix`, `doctor`, `secret`, `schedule`), or to the Alerts panel's
  behaviour.
- TanStack Table and TanStack Virtual are left out. Nothing here is a table. The activity
  log is at most 300 lines, and virtualising it would break selecting the log to copy it.

## Must not happen

- Gathered text (a PR title, a Slack message, a review note) reaching the page as markup.
- A review posted from stale state: the file and line of a note still come from the
  stored draft on the server, never from the page.
- An inline script without a nonce, or `'unsafe-inline'` for scripts in the content
  security policy.
- Node-only code (secrets, the config, `child_process`) in the browser bundle.
- A fix or a review post cut short by a restart.
- The server answering a request made under another host name, or acting on a POST that
  does not carry the page's token.

## Constraints

- The CLI still runs as plain TypeScript under Node 24 (type stripping). Type stripping
  cannot run TSX, so the CLI never imports a `.tsx` file or a route.
- The standing rules of the project hold: Slack and the calendar are only read; GitHub is
  written to only by a Fix press and a Post press; a review's words are never logged;
  tokens live only in the environment or the token store.
- New packages and the browser download for the tests need the owner's OK. The lock file
  stays out of git.

## Approaches

1. **Hand-rolled server rendering.** Our own server renders React with a Vite-built
   bundle and inlines everything into one file. Keeps the single-file page and the
   hash-based policy, but it is a bespoke set-up nobody else uses, with our own watcher.
2. **Vite dev server and TanStack Query, our server kept.** Hot reload and typed data
   fetching, with the API, the token and the policy untouched. Less to rewrite, but the
   server stays hand-written and there is no routing library to learn from.
3. **TanStack Start end to end (chosen).** Start is the server. Routes, loaders and
   server functions replace the request handler; Vite's dev server replaces the watcher
   and the supervisor. Costs: the single-file page that could be opened from disk goes,
   the policy moves from a script hash to a nonce, and the code behind Fix and Post is
   reached through the framework.

The owner picked 3, with the look unchanged.

## Design

### What stays framework-free

Everything that decides what to do stays plain TypeScript, tested with `node:test`:

- `src/core`, `src/sources`, `src/enrich`, `src/cli`: unchanged.
- **The models.** A source returns its panels as data (`PanelModel`: id, title, tint,
  `kind`, `body`), not HTML. `pageModel()` gathers them into one JSON value: the date
  line, what needs you, what is stale, a section per panel, the refresh options. All
  grouping, sorting and time formatting happens here. Every date and time in the model is
  already a string, so server and browser cannot disagree.
- **The runtime.** What `createApp` holds today (the job queue, the live timer, the
  activity log, the fix in hand, reviews on their way) becomes `createRuntime()`: one
  method per thing the page can ask for, no HTTP in it. One runtime lives for the life of
  the process.

### What Start does

- **Routes.** `src/routes/__root.tsx` is the HTML document. `src/routes/index.tsx` is the
  dashboard: its loader preloads the page model, and its search params say which dialog
  is open (`?dialog=log`, `?dialog=options`, `?review=<key>`), so a reload brings the same
  dialog back and Back closes it. `src/routes/api/activity.stream.ts` is a server route
  that streams the activity log as server-sent events.
- **Server functions** (`src/server/dashboard.functions.ts`): one per runtime method. Each
  validates its input with a Zod schema and calls the runtime. Nothing else is in them.
- **Middleware** (`src/start.ts`): every request must be addressed to `127.0.0.1` or
  `localhost`; every page gets the security headers and a fresh nonce; server functions
  get Start's CSRF check; every function that changes something also requires the page's
  token, which a client middleware reads from the page and sends as
  `x-divination-token`.
- **Dev and production.** `pnpm dev` is `vite dev`: hot reload for components, routes and
  server functions. `pnpm build` then `pnpm start` runs the built server with Nitro's
  Node output. Both listen on `127.0.0.1` only. The file watcher and restart supervisor
  are deleted. The runtime is kept on `globalThis` in dev so hot reload never makes a
  second timer; code the timer itself runs needs a restart of `pnpm dev` to take effect.

### State in the browser

- **Query.** `status` is polled (every 3 s, every 1 s while a job runs, also in a
  background tab). `view` is the page model, preloaded by the loader and read with
  `useSuspenseQuery`; it is refetched when the status says the data changed. Every button
  is a mutation over a server function. When the server has restarted, the page reloads,
  because its token is no longer good.
- **Holds.** An open review dialog, or a review on its way to GitHub, holds both the
  refetch and the reload until it is done, as today.
- **Form.** The review dialog is a TanStack Form: a tick and a text box per note, the
  kind of review, my message. What it would send is derived from the form's values by
  pure functions.
- **Kept in the browser, same keys and formats as today:** theme and shut folds in
  `localStorage`; review ticks and (across a reload) scroll positions in
  `sessionStorage`.

### Tests

| Layer | Runner | Covers |
|---|---|---|
| Node code: core, sources, models, runtime, schemas, guards | `node:test` | Every decision |
| Components and hooks | Vitest browser mode (Chromium) | What is drawn and what a press does, against a fake API |
| The app | Playwright against `pnpm dev` with invented data | Server render, hydration, headers, dialogs, the token |

The app has a fixtures mode (`DIVINATION_FIXTURES=1`): it draws the invented sample page,
never starts the timer, and refuses every action. All end-to-end tests and all of the
builder's own checks use it, so nothing they do can reach Slack, GitHub or Claude.

### Migration

The Start app is built beside the old server, which keeps working untouched until the
last PR. Six PRs: the Start scaffold and test rigs; the models; the runtime and server
functions; state and shell; the panels; the swap (delete the old server, the renderer,
the page script and their tests).

## Behaviour that changes

- The page no longer reloads when data changes; it redraws in place.
- An open dialog is in the address bar.
- There is no page file to open from disk. With the server stopped, an open tab says
  "server not running", as today; a new tab shows nothing.
- `divination serve` no longer restarts itself when code changes. `pnpm dev` hot-reloads;
  `pnpm start` runs what was last built.
- `divination render` is removed.

Nothing else is meant to change. Anything else that does is a bug.

## Calls made here that were not the owner's

- Expected refusals ("busy", "no such PR") come back from a server function as a value,
  not a thrown error, so the page can word them.
- Components get the server functions through a context, so tests pass fakes without
  mocking modules.
- Components keep today's class names so the existing CSS applies unchanged. The CSS is
  split by feature in the last PR as a pure move.
- `verbatimModuleSyntax` is switched off, as Start's docs require; a lint rule keeps
  `import type` honest for the code Node runs directly.

## Left to the builder

- How the nonce reaches the router and Start's inline scripts in the installed version.
  The acceptance test is fixed (Task 2); the wiring is not.
- Exact option names where the installed versions differ from the plan's snippets.
- How components are split inside a panel, beyond the files the plan names.
