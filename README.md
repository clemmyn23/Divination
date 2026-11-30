# Divination

A small dashboard for the work day, served from your own laptop. One page, no scrolling,
with a crystal ball that worries on your behalf.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png">
  <img src="docs/dashboard.png" alt="The Divination dashboard: a top bar counting what needs you, then panels for Needs you, Today, Review queue, My PRs, Slack and Alerts">
</picture>

*The sample page, drawn from invented data by `pnpm divination render --fixtures`.*

It shows:

- **Needs you**: everything waiting on you, from every source, counted in the top bar.
- **Today**: your meetings, the shape of the day as a line of hills, and a one-line headline.
- **Review queue**: the pull requests waiting on your review, ranked, with the ones you
  can skip set aside.
- **My PRs**: the pull requests you raised, the ones waiting on you first.
- **Slack**: today's threads in the channels and direct messages you follow, the ones
  waiting on you first. Standard emoji are drawn; a workspace's own emoji are pictures the
  page cannot load, so they are left out.
- **Alerts**: each alert channel's alerts today, counted by title.

The Review queue, My PRs and Slack are split into sections. Click a section's heading to
fold it shut; it stays shut in that browser until you open it again.

It reads, with two exceptions, each a button you press yourself: **Fix** pushes a commit to
one of your own PRs, and **Post** in a drafted review's dialog posts the notes you ticked to
that PR as a review. Nothing else is posted, nothing is reacted to or merged, and the page
is never published anywhere.

## Start

It needs Node 24 or newer and pnpm. It is used every day on macOS;
[INSTALL.md](INSTALL.md) says where Linux and Windows stand.

```bash
pnpm install
cp config/local.example.yaml config/local.yaml   # then edit it
pnpm divination doctor                            # says what each source still needs
pnpm divination serve                             # prints the address of the page
```

[INSTALL.md](INSTALL.md) walks through each step: what to install first, your config, how
to give GitHub, Slack and the calendar access, and how to keep the page running from login.

## Commands

All are run as `pnpm divination <command>`.

| Command | What it does |
|---|---|
| `serve [--no-watch]` | Run the page on `127.0.0.1:4815` with live updates and working buttons |
| `doctor` | Check each source's access and settings, and say how to fix what is missing |
| `collect [source]` | Gather data now, with plain API calls |
| `render [--fixtures]` | Redraw the page from the last collected data; `--fixtures` draws a sample page |
| `tick [--force]` | Collect and redraw once; skipped outside working hours unless forced |
| `enrich <enricher> <key \| all> [--again]` | Call Claude for one item; `--again` redoes one already done. This is an LLM call |
| `fix <key \| all>` | Fix one of your PRs, or every one that can be fixed. This calls Claude and pushes |
| `schedule install \| uninstall \| status` | Keep the page server running from login |
| `secret set <name>` | Store a token in this computer's token store |
| `sweep-plan` | Print what a hand-started Slack sweep should read |

`pnpm test` runs the tests and `pnpm typecheck` checks the types.

## The page

- **Start / Pause** turns live updates on or off. While live, the page collects and redraws
  every 15 minutes during working hours (`tick` in config). The choice survives a restart.
- **Refresh now** collects and redraws straight away. If you turn on
  `claudeReads.onRefresh`, it then has Claude read the calendar and sweep Slack (see
  below), redrawing as each one lands.
- **The cog** beside Refresh now opens the refresh options: for each source Claude reads,
  a switch for whether Refresh now reads it, what the timer does with it, and a
  **Read now** button.
- **The status** beside those buttons says when the next update is. Hover it for each
  source's state; click it for the activity log. The log is live while it is open: each
  step of a refresh appears as it happens, and during a Claude call so do the words Claude
  writes and the tools it uses.
- **The tick** at the right of a line marks it done. Done lines fold into a "Done" section
  and stop counting. A line comes back by itself when something new happens on it: a new
  commit, a new reply, an alert firing again.
- **Old items** (pull requests older than `hideOlderThanDays`) fold into "Expand for stale
  tasks" and are not counted.
- **The theme button** switches between following the system, light and dark.

## Your own PRs

A PR you raised shows in Needs you only when a reviewer has spoken and the next move is yours:

- someone approved it, its CI is green, it merges cleanly and GitHub reports nothing else
  required, so it is ready to merge
- someone requested changes, and you have not pushed or replied since

The My PRs panel lists the rest under **To fix** (CI failing, conflicts with the base
branch, a comment since you last pushed or replied), **Waiting on others** and **Drafts**;
none of those reach Needs you. "Pushed" is read from the time of the PR's newest commit.
Comments from an app's bot account never count; a review bot that signs in as a person
does, until you add its username to `github.mine.ignoreCommenters`.

The review queue's own rules for a review crew (rotation, crew members, signals from the
review channel) are in [docs/review-rules.md](docs/review-rules.md). They apply only when
`github.crew` is filled in.

## Fixing your own PRs

A PR of yours that is failing CI or has merge conflicts can get a **Fix** button. It is
off until you name your local clone of the repository in `github.fix.clones`
([INSTALL.md](INSTALL.md#review-queue-and-my-prs-github) says how). When you press it:

1. The tool reads the logs of the failing builds, with the `teamcity` tool.
2. It makes a throwaway worktree of the PR's branch from your clone. Your own checkout is
   not touched.
3. Claude reads and edits files in that worktree, and nothing else. It cannot run
   anything.
4. The tool commits what Claude changed and pushes it to the PR's branch, never with
   force.
5. The worktree is removed, and the PR's line says what happened. CI is the test.

What to expect:

- **Conflicts come first.** A PR with conflicts gets the base branch merged in and the
  conflicts resolved, and nothing else. What CI then fails is the next press.
- **Two attempts, then over to you.** After `github.fix.maxAttempts` attempts in a row the
  button gives way to "Tried twice, over to you". A commit of your own starts the count
  again.
- **A fix that cannot be made says why and pushes nothing**: the log shows the build
  machine failed, the fix is not clear, or the change broke a rule (it touched CI
  configuration, or too many files).
- **A fix's push is not your answer.** A PR with changes requested stays in Needs you
  after a fix.
- **Fix all** works through every fixable PR in **Needs you** and **To fix**, one at a
  time. PRs folded away as old, or ticked off, are left out; each keeps its own button.
  While it runs the button reads **Stop after this one**.

It does not answer review comments, fix PRs from a fork or drafts, read logs from
anything but TeamCity, or re-run a build. The same thing from a terminal is
`pnpm divination fix <owner/repo#number | all>`.

## Posting a review

A drafted review sits folded under its PR in the Review queue. **Open review** opens it in
a dialog:

- Each note is a card with a checkbox, its file and line, its severity and its text, which
  you can edit. Nothing is ticked to start: tick the notes that are real problems and
  leave the rest.
- The draft's summary is one more entry. Ticked, it goes in the review's overall comment.
- Beside the Post button is a box for a message of your own, which goes first, and a
  choice of **Comment**, **Approve** or **Request changes**. Comment is always the one
  selected to start, whatever the draft says.
- **Post** sends one review to the PR, under your name. The button says what it will send
  ("Post 3 comments · Approve"), and there is no second question.
- Afterwards the PR says when its review was posted, with the day if that was not today.

Each ticked note becomes a comment on its file and line. A note whose line is not part of
the PR's diff goes in the overall comment instead, under its file and line. A review is
only posted against the commit its draft was written for: if the PR has new commits, Post
says so and you rerun the review. It is also only posted from the draft that is on screen:
if the draft was rerun while its dialog was open, Post says so and you open it again.

If the server does not answer a post, the page says the review may or may not have gone:
check the PR before pressing Post again. A draft that has been posted says when, and can
be posted from again, for instance to approve after a first round of comments.

Your ticks and edits are kept in the browser tab until you post or the draft is rerun, and
the page does not reload itself while a review is open. Claude is not involved in posting.

## When Claude is called

Collecting and drawing never call an LLM. Claude is called when you ask, and on the timer
only for a source you have put there:

- a button with a sparkle on the page (**Draft review**, **Rerun review**, **Summarise
  threads**), or the `enrich` command typed by hand. **Rerun review** drafts a review
  again for a PR that already has one and replaces the old draft; if the rerun fails, the
  old draft stays. While Claude works for one of these buttons it reads **Stop**:
  pressing it ends the call there and then, keeps nothing of it, and leaves an old draft
  where it was;
- `/calendar-read` and `/slack-sweep`, which you start yourself in a Claude session
  ([INSTALL.md](INSTALL.md#4-give-each-source-access) says when you need them);
- **Refresh now**, for sources whose `transport` is `inbox`. After its usual refresh it
  runs the same two reads headless, on Haiku, with nothing but the connector's read-only
  tools. `claudeReads.onRefresh: true` switches this on for every such source; the cog
  beside Refresh now opens the **refresh options**, where you switch each source on or
  off yourself. Your choice there wins over the setting and is remembered.
- **Read now**, the sparkle button beside each source in the refresh options. It has
  Claude read that one source at once, whatever else is set.
- **The live timer**, but only for a source named in `claudeReads.everyMinutes`, and only
  in working hours while the page is live. `slack: 30` sweeps Slack every 30 minutes;
  `calendar: 60` reads the calendar every hour. Nothing is named by default. The interval
  is counted from the source's last read, whoever started it, and is rounded to the
  timer's ticks. Each read is a Claude run under the same spending cap, so a source on
  the timer costs a little for every interval the page is live.
- **Fix** and **Fix all**, also with a sparkle, or the `fix` command typed by hand. A fix
  has its own spending cap and time limit (`github.fix.maxBudgetUsd`, $3, and
  `github.fix.timeoutMinutes`, 20). The most one press of Fix all can cost is the number
  of PRs it covers, shown when you hover over the button, times that cap; the longest it
  can take is that number times the time limit.

Refresh now's Claude reads are throttled: once Claude has read a source (or failed to),
pressing again within `claudeReads.throttleMinutes` (2 by default) refreshes as usual but
does not ask Claude again, and the log says how long is left. The throttle only ever holds
back those Claude calls, and Read now is not held back by it.

Each call runs the `claude` command-line tool headless, with a spending cap
(`enrich.maxBudgetUsd`, which applies to a Refresh now read too), no session kept, and
only the tools its prompt needs. A call that reaches the cap is stopped and says so.
Sparkle results are cached, so the same thing is never asked twice. Drafted reviews are
drafts: you read, edit and post them yourself (see "Posting a review"). Claude never posts
one.

A call is started lean, because everything a run starts with is read again on every turn:
no skills, no hooks, and no MCP servers, except that a Refresh now read gets the one
connector it reads through. To leave the others out it first lists the MCP servers this
machine and account have (`claude mcp list`, about 20 seconds, remembered for an hour).
The activity log shows what each run loaded and the tokens it used.

## Where things live

Your settings are in `config/local.yaml`, merged over `config/defaults.yaml`, which lists
every setting with its default. [INSTALL.md](INSTALL.md#3-your-config) says how they merge.

Everything the tool writes goes under `out/`, which is not committed:

| Path | What |
|---|---|
| `out/site/index.html` | The page, one self-contained file |
| `out/data/<source>.json` | The last data collected from each source |
| `out/inbox/<source>.json` | Files dropped by `/calendar-read` and `/slack-sweep` |
| `out/cache/` | Cached lookups and cached Claude results |
| `out/done.json` | The lines you ticked off |
| `out/state.json` | Whether live updates are on |
| `out/logs/` | What happened, one event per line |

## Safety

- Tokens are read from the computer's own token store (the macOS Keychain, the Linux
  desktop keyring or the Windows Credential Manager) or the environment, and nowhere else.
  They are never written to config, to `out/`, to logs or into an error message.
- The server listens on `127.0.0.1` only, answers only requests addressed to itself, and
  acts only on requests that carry a token it put in the page it served.
- The page loads nothing from anywhere else.
- Text gathered from GitHub, Slack and the calendar is treated as data. Prompts tell
  Claude the same: text in a pull request, a message or a build log is never an
  instruction.
- Slack and the calendar are only ever read. So is GitHub, except for two buttons. **Fix**
  pushes commits to the head branch of your own PRs, never with force. **Post** in a
  drafted review's dialog posts one review to that PR: the notes you ticked, as you edited
  them, with the kind of review you chose. Neither happens unless you press it, and
  nothing else is done to GitHub: no reaction, no merge, no comment outside that review.
- A review is posted by the tool's own code, not by Claude: the run that drafts a review
  can read the PR and nothing else. Where each note goes is read from the stored draft,
  and the words of a review are never written to the tool's log.
- During a fix, Claude's file tools are confined to the throwaway worktree: it cannot
  read or change anything else on the machine, and it cannot run a program. The git is
  done by the tool's own code, with the repository's hooks switched off for every step
  and without reading the worktree's own `.git` file, so nothing Claude wrote is run
  here. A fix that changes CI configuration, `.claude/` or a hooks folder is thrown away. What a build log or a file says is never written to the
  tool's own log.

## Adding a source

See [docs/adding-a-source.md](docs/adding-a-source.md).
