# Divination

A small dashboard for the work day, served from your own laptop. One page, no scrolling,
with a crystal ball that worries on your behalf.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png">
  <img src="docs/dashboard.png" alt="The Divination dashboard: a top bar counting what needs you, then panels for Needs you, Today, Review queue, My PRs, Slack and Alerts">
</picture>

*The sample page, drawn from invented data by `pnpm dev`.*

- **Needs you**: everything waiting on you, from every source, counted in the top bar.
- **Today**: your meetings, the shape of the day as a line of hills, and a one-line headline.
- **Review queue**: the pull requests waiting on your review, ranked, the skippable ones set
  aside.
- **My PRs**: the pull requests you raised, the ones waiting on you first.
- **Slack**: today's threads in the channels and direct messages you follow. Standard emoji
  are drawn; a workspace's own are left out.
- **Alerts**: each alert channel's alerts today, counted by title.

It only reads, except for two buttons you press yourself: **Fix** pushes a commit to one of
your own PRs, and **Post** posts a review you ticked. Nothing else is posted, reacted to or
merged, and the page is never published.

## Start

It needs Node 24 or newer and pnpm. It is used every day on macOS;
[INSTALL.md](INSTALL.md) says where Linux and Windows stand.

```bash
pnpm install
cp config/local.example.yaml config/local.yaml   # then edit it
pnpm divination doctor                            # says what each source still needs
pnpm build                                        # builds the page
pnpm start                                        # prints the address of the page
```

[INSTALL.md](INSTALL.md) walks through each step: what to install first, your config, how
to give GitHub, Slack and the calendar access, and how to keep the page running from login.

## Commands

All are run as `pnpm divination <command>`.

| Command | What it does |
|---|---|
| `serve` | Run the built page on `127.0.0.1:4815` with live updates and working buttons. `pnpm start` is the same |
| `doctor` | Check each source's access and settings, and say how to fix what is missing |
| `collect [source]` | Gather data now, with plain API calls |
| `tick [--force]` | Collect once, and tell an open page to look again; skipped outside working hours unless forced |
| `enrich <enricher> <key \| all> [--again]` | Call Claude for one item; `--again` redoes one already done. This is an LLM call |
| `fix <key \| all>` | Fix one of your PRs, or every one that can be fixed. This calls Claude and pushes |
| `schedule install \| uninstall \| status` | Keep the page server running from login |
| `secret set <name>` | Store a token in this computer's token store |
| `sweep-plan` | Print what a hand-started Slack sweep should read |

The page itself is a TanStack Start app, with scripts of its own:

| Script | What it does |
|---|---|
| `pnpm build` | Build the page. Run it once after cloning, and again after a pull that changes it |
| `pnpm start` | Run what was last built. It does not pick up code changes until the next build |
| `pnpm dev` | Run the sample page from source with hot reload, for working on the dashboard itself |
| `pnpm dev:live` | The same, on my real data and with working buttons |
| `pnpm test` | The Node tests (`node:test`) and the component tests (Vitest, in a real browser) |
| `pnpm test:e2e` | The whole app in a browser (Playwright), on invented data |
| `pnpm typecheck` | Check the types |
| `pnpm lint` / `pnpm lint:fix` | Check the code with oxlint and its formatting with oxfmt; fix what can be fixed |

`pnpm dev` shows the sample page: invented data, no timer, and every button refused. It
is how the page is looked at and tested without anything reaching Slack, GitHub or
Claude. `pnpm start` does the same when `DIVINATION_FIXTURES=1` is set.

`pnpm dev:live` runs from source on real data. Stopping it does not wait for a fix or a
review that is on its way, as stopping `pnpm start` does: do not stop it while one runs.

The browser tests need Chromium once:
`pnpm exec playwright install chromium`.

## The page

- **Start / Pause** turns live updates on or off: a collect every 15 minutes in working
  hours (`tick` in config). The page redraws in place when there is something new.
- **Refresh now** collects at once. **The cog** beside it opens the refresh
  options: which sources Claude also reads on Refresh now, what the timer does with each,
  and a **Read now** button for each.
- **The status** says when the next update is. Hover it for each source's state; click it
  for the live activity log, which shows each step of a refresh and, during a Claude call,
  what Claude writes and the tools it uses.
- **The tick** on a line marks it done. Done lines fold away and stop counting; a line
  comes back when something new happens on it.
- **Section headings** in the Review queue, My PRs and Slack fold their section shut. It
  stays shut in that browser until you open it.
- **Old pull requests** (older than `hideOlderThanDays`) fold into "Expand for stale tasks"
  and are not counted.
- **The theme button** switches between following the system, light and dark.
- **An open dialog** (the log, the refresh options, a review) is in the address bar: a
  reload brings it back and Back closes it.

## Your own PRs

A PR you raised reaches Needs you only when the next move is yours: it is approved, green
and mergeable, or someone requested changes and you have not pushed or replied since.

My PRs lists the rest under **To fix** (CI failing, conflicts, a comment since you last
pushed or replied), **Waiting on others** and **Drafts**. Comments from an app's bot
account never count; a review bot that signs in as a person does, until you add it to
`github.mine.ignoreCommenters`.

The review queue's rules for a review crew are in
[docs/review-rules.md](docs/review-rules.md). They apply only when `github.crew` is set.

## Fixing your own PRs

A PR of yours with failing CI or merge conflicts gets a **Fix** button once you name your
local clone in `github.fix.clones`
([INSTALL.md](INSTALL.md#review-queue-and-my-prs-github) says how). A press reads the
failing TeamCity logs, makes a throwaway worktree of the PR's branch (your checkout is not
touched), has Claude edit files there and nothing else, then commits and pushes to the
PR's branch, never with force. CI is the test.

- **Conflicts come first**: the base branch is merged in and the conflicts resolved,
  nothing else. What CI then fails is the next press.
- **Two attempts, then over to you** (`github.fix.maxAttempts`). A commit of your own
  starts the count again.
- **A fix that cannot be made says why and pushes nothing**: the build machine failed, the
  fix is not clear, or it touched CI configuration or too many files.
- **A fix's push is not your answer**: a PR with changes requested stays in Needs you.
- **Fix all** works through every fixable PR in Needs you and To fix, one at a time,
  leaving out those folded away or ticked off. While it runs its button reads **Stop after
  this one**.

It does not answer review comments, fix PRs from a fork or drafts, read logs from anything
but TeamCity, or re-run a build. From a terminal:
`pnpm divination fix <owner/repo#number | all>`.

## Posting a review

A drafted review sits folded under its PR. **Open review** opens it in a dialog: tick the
notes that are real problems (none is ticked to start), edit their text, add a message of
your own, choose **Comment**, **Approve** or **Request changes** (Comment to start), and
press **Post**. The button says what it will send, and there is no second question.

- Each ticked note becomes a comment on its file and line. One whose line is outside the
  PR's diff goes in the overall comment, as does the draft's summary if you tick it.
- A review is only posted against the commit its draft was written for, and from the draft
  on screen. If either has moved on, Post says so and you rerun or reopen it.
- If the server does not answer, the review may or may not have gone: check the PR before
  pressing Post again.
- A posted draft says when, and can be posted from again, for instance to approve after a
  round of comments.
- Ticks and edits are kept in the browser tab until you post or the draft is rerun. Claude
  is not involved in posting.

## When Claude is called

Collecting and drawing never call an LLM. Claude is called only by:

- **A sparkle button** (**Draft review**, **Rerun review**, **Summarise threads**) or the
  `enrich` command. Results are cached, so the same thing is never asked twice, and a
  rerun replaces the old draft only if it succeeds. While Claude works the button reads
  **Stop**: pressing it ends the call and keeps nothing of it. A review of a PR that
  changes more than 3,000 lines (`github.review.confirmOverLines`; 0 never asks) asks
  first, because it takes Claude longer and costs more.
- **`/calendar-read` and `/slack-sweep`**, which you start yourself in a Claude session
  ([INSTALL.md](INSTALL.md#4-give-each-source-access) says when you need them).
- **Refresh now**, for a source whose `transport` is `inbox` and that is switched on
  (`claudeReads.onRefresh`, or its switch in the refresh options, which wins). It runs the
  same two reads headless, on Haiku, with only the connector's read-only tools. A source
  read less than `claudeReads.throttleMinutes` (2) ago is not read again.
- **Read now** in the refresh options: that one source, at once.
- **The live timer**, only for a source named in `claudeReads.everyMinutes` (for example
  `slack: 30`, `calendar: 60`; none by default), in working hours while the page is live.
  Every read costs a little.
- **Fix** and **Fix all**, or the `fix` command. Each fix has its own cap and time limit
  (`github.fix.maxBudgetUsd`, $3; `github.fix.timeoutMinutes`, 20). Fix all can cost up to
  that times the number of PRs it covers, shown when you hover over the button.

Each call runs the `claude` command-line tool headless, under a spending cap
(`enrich.maxBudgetUsd`), with no session kept, no skills or hooks, only the tools its
prompt names, and no MCP servers beyond the one connector a read needs. To leave the
others out, a read first lists this machine's MCP servers (about 20 seconds, remembered
for an hour). The activity log shows what each run loaded, used and cost.

## Where things live

Your settings are in `config/local.yaml`, merged over `config/defaults.yaml`, which lists
every setting with its default. [INSTALL.md](INSTALL.md#3-your-config) says how they merge.

Everything the tool writes goes under `out/`, which is not committed:

| Path | What |
|---|---|
| `out/data/<source>.json` | The last data collected from each source |
| `out/inbox/<source>.json` | Files dropped by `/calendar-read` and `/slack-sweep` |
| `out/cache/` | Cached lookups and cached Claude results |
| `out/done.json` | The lines you ticked off |
| `out/state.json` | Whether live updates are on, and your refresh options |
| `out/logs/` | What happened, one event per line |
| `out/changed` | Touched whenever what the page shows changes; an open page watches it |

`pnpm build` writes the built page to `.output/`, which is not committed either.

## Safety

- Tokens are read from the computer's own token store (the macOS Keychain, the Linux
  desktop keyring or the Windows Credential Manager) or the environment, and are never
  written to config, to `out/`, to logs or into an error message.
- The server listens on `127.0.0.1` only. It answers only requests that come from this
  machine and are addressed to it by its own name, and acts only on requests that carry
  the token it put in the page. What a page sends is checked against a schema first.
- The page loads nothing from anywhere else: its content security policy allows scripts
  from this server or carrying that response's nonce, and nothing inline otherwise.
- Text from GitHub, Slack, the calendar and build logs is data, never an instruction, and
  the prompts tell Claude the same.
- Slack and the calendar are only ever read. So is GitHub, except for **Fix** (a push to
  the head branch of your own PR, never with force) and **Post** (one review: the notes
  you ticked, as you edited them). No reaction, no merge, no other comment.
- A review is posted by the tool's own code, not by Claude: the run that drafts one can
  read the PR and nothing else. Where each note goes comes from the stored draft, and a
  review's words are never written to the log.
- During a fix Claude can read and edit files in the throwaway worktree only, and cannot
  run a program. The tool does the git itself, with hooks off, so nothing Claude wrote is
  run. A fix that changes CI configuration, `.claude/` or a hooks folder is thrown away,
  and what a build log or a file says is never written to the log.

## How the page is made

Each source turns what it gathered into panels as plain data (`model()`), and
`pageModel()` gathers those into one value: the date line, what needs you, a section per
panel. All the deciding happens there, in plain TypeScript.

The page is a [TanStack Start](https://tanstack.com/start) app over that:

- `src/routes/index.tsx` is the dashboard. Its loader loads the model on the server, the
  page is drawn there, and the browser takes it over.
- `src/components/` draws it: one component per kind of panel.
- `src/state/` is the browser's side: the server's status is polled with TanStack Query,
  and the model is asked for again when the status says something changed.
- `src/server/dashboard.functions.ts` is what a page can ask for, as server functions.
  Each checks its input and calls `src/server/runtime.ts`, which holds the job queue, the
  timer and the activity log and knows nothing of HTTP.
- `src/start.ts` and `src/server/middleware.ts` are the checks every request passes.

## Adding a source

See [docs/adding-a-source.md](docs/adding-a-source.md).
