import { expect, test } from "vitest";

import type { MyPrsBody } from "../../../../sources/github/mine.model.ts";
import { status } from "../../../__test__/harness.tsx";
import { $, $$, drawPanel, myItem, texts } from "../../panels.harness.tsx";
import { FixButton } from "../FixButton.tsx";
import { MyPrsPanel } from "../MyPrsPanel.tsx";

const body = (over: Partial<MyPrsBody> = {}): MyPrsBody => ({
  groups: [],
  stale: [],
  done: [],
  ...over,
});
const fixes = () => $$<HTMLButtonElement>("button[data-fix]");
const said = () => fixes().map((b) => [b.dataset.fix, b.textContent, b.disabled]);
const FIX_ALL = { name: "fix:all", startedAt: 5 };

test("my PRs are grouped by what each waits on, each group a section with its count", async () => {
  await drawPanel(
    <MyPrsPanel
      body={body({
        groups: [
          { on: "me", title: "Needs you", fixAll: 0, items: [myItem(7, { needsYou: true })] },
          { on: "others", title: "Waiting on others", fixAll: 0, items: [myItem(9), myItem(10)] },
        ],
      })}
    />,
    {},
    {},
    "my-prs",
  );
  await expect.poll(() => texts("h3.group")).toEqual(["Needs you · 1", "Waiting on others · 2"]);
  expect($$("details.fold").map((d) => d.dataset.fold)).toEqual(["me", "others"]);
  expect($$("li.item").map((li) => li.className)).toEqual([
    "item pr needs-you",
    "item pr",
    "item pr",
  ]);
});

test("each PR is a title and one meta line: where, size, CI, the review's verdict, and why", async () => {
  await drawPanel(
    <MyPrsPanel
      body={body({
        groups: [
          {
            on: "me",
            title: "Needs you",
            fixAll: 0,
            items: [
              myItem(7, { verdict: "approved", why: "ready to merge" }),
              myItem(8, { ci: "fail", why: "merge conflicts, 2 comments to answer" }),
              myItem(11, { ci: "fail" }),
            ],
          },
        ],
      })}
    />,
  );
  await expect.poll(() => $$("p.meta").length).toBe(3);
  expect($$("p.meta").map((p) => p.innerHTML)).toEqual([
    'o/r#7 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-pass">CI ✓</span> · <span class="tag">approved</span> · ready to merge',
    'o/r#8 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-fail">CI ✗</span> · merge conflicts, 2 comments to answer',
    'o/r#11 · <span class="adds">+1,200</span> <span class="dels">−34</span> · <span class="ci-fail">CI ✗</span>',
  ]);
});

test("the last fix attempt is told under the meta line, then the Fix button, then the tick", async () => {
  await drawPanel(
    <MyPrsPanel
      body={body({
        groups: [
          {
            on: "fix",
            title: "To fix",
            fixAll: 0,
            items: [
              myItem(8, { canFix: true, fixNote: "Fix failed: <b>x</b>" }),
              myItem(9, { fixNote: "Tried twice, over to you. Last: needs a database change." }),
            ],
          },
        ],
      })}
    />,
  );
  await expect.poll(() => $$("li.item").length).toBe(2);
  const [fixable, spent] = $$("li.item");
  expect([...fixable.children].map((el) => `${el.tagName}.${el.className}`)).toEqual([
    "A.",
    "P.meta",
    "P.fix-note",
    "BUTTON.",
    "BUTTON.tick",
  ]);
  expect(fixable.querySelector(".fix-note")!.textContent).toBe("Fix failed: <b>x</b>");
  expect(fixable.querySelector("b")).toBeNull();
  // At the limit the button gives way to words.
  expect(spent.querySelector("button[data-fix]")).toBeNull();
  expect(spent.querySelector(".fix-note")!.textContent).toContain("over to you");
});

test("Fix all sits under the heading of the group it is given to, and says how many it fixes", async () => {
  await drawPanel(
    <MyPrsPanel
      body={body({
        groups: [
          { on: "me", title: "Needs you", fixAll: 0, items: [myItem(7, { canFix: true })] },
          { on: "fix", title: "To fix", fixAll: 3, items: [myItem(8, { canFix: true })] },
        ],
      })}
    />,
  );
  await expect.poll(() => fixes().length).toBe(3);
  const [, toFix] = $$("details.fold");
  expect([...toFix.children].map((el) => el.tagName)).toEqual(["SUMMARY", "BUTTON", "UL"]);
  const all = toFix.querySelector<HTMLButtonElement>(":scope > button")!;
  expect([all.dataset.fix, all.title, all.textContent]).toEqual([
    "all",
    "Fixes 3 PRs, one at a time",
    "Fix all",
  ]);
});

test("old and ticked-off PRs fold away, keeping their own Fix button; with none open the panel says so", async () => {
  const some = await drawPanel(
    <MyPrsPanel
      body={body({
        stale: [myItem(12, { canFix: true })],
        done: [myItem(13, { canFix: true, done: true })],
      })}
    />,
  );
  await expect
    .poll(() => texts("#body > details > summary"))
    .toEqual(["Expand for stale tasks · 1", "Done · 1"]);
  expect(fixes().map((b) => b.dataset.fix)).toEqual(["o/r#12", "o/r#13"]);
  await some.screen.unmount();
  await drawPanel(<MyPrsPanel body={body()} />);
  await expect.poll(() => $("#body")?.innerHTML).toBe('<p class="quiet">No open PRs of yours.</p>');
});

test("pressing Fix starts a fix for that PR, says so, and switches every other Fix button off", async () => {
  const page = await drawPanel(
    <>
      <FixButton prKey="o/r#8" />
      <FixButton prKey="o/r#9" />
      <FixButton all={2} />
    </>,
  );
  await expect.poll(said).toEqual([
    ["o/r#8", "Fix", false],
    ["o/r#9", "Fix", false],
    ["all", "Fix all", false],
  ]);
  page.api.set({ status: status({ job: { name: "fix:o/r#8", startedAt: 1 } }) });
  fixes()[0].click();
  await expect.poll(said).toEqual([
    ["o/r#8", "Fixing…", true],
    ["o/r#9", "Fix", true],
    ["all", "Fix all", true],
  ]);
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "fix", args: ["o/r#8"] }]);

  // The fix ends: the button is itself again.
  page.api.set({ status: status({ lastJob: { name: "fix:o/r#8", ok: true, finishedAt: 9 } }) });
  await page.advance(1000);
  await expect.poll(() => said()[0]).toEqual(["o/r#8", "Fix", false]);
});

test("Fix all fixes every one, and while it runs its own button stops it after the PR in hand", async () => {
  const page = await drawPanel(
    <>
      <FixButton all={2} />
      <FixButton prKey="o/r#8" />
    </>,
  );
  await expect.poll(() => fixes()[0]?.disabled).toBe(false);
  page.api.set({
    status: status({ job: FIX_ALL, fix: { key: "o/r#8", index: 1, total: 2, stopping: false } }),
  });
  fixes()[0].click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "fix", args: ["all"] }]);
  await expect.poll(said).toEqual([
    ["all", "Stop after this one", false],
    ["o/r#8", "Fix", true],
  ]);

  page.api.set({
    status: status({ job: FIX_ALL, fix: { key: "o/r#8", index: 1, total: 2, stopping: true } }),
  });
  fixes()[0].click();
  await page.advance(0);
  expect(page.api.calls[1]).toEqual({ name: "stopFix", args: [] });
  await expect.poll(() => said()[0]).toEqual(["all", "Stopping after this one…", true]);
});

test("a stop the server will not take gives the stop button back", async () => {
  const page = await drawPanel(<FixButton all={2} />, {
    status: status({ job: FIX_ALL, fix: { key: "o/r#8", index: 1, total: 2, stopping: false } }),
  });
  await expect.poll(() => said()[0]).toEqual(["all", "Stop after this one", false]);
  page.api.set({ answer: { ok: false, code: 409, error: "nothing to stop" } });
  fixes()[0].click();
  await page.advance(0);
  await expect.poll(() => said()[0]).toEqual(["all", "Stop after this one", false]);
});

test("a fix the server does not take gives the button straight back; with the server down Fix is off", async () => {
  const page = await drawPanel(<FixButton prKey="o/r#8" />);
  await expect.poll(() => fixes()[0]?.disabled).toBe(false);
  page.api.set({ answer: { ok: false, code: 409, error: "busy" } });
  fixes()[0].click();
  await page.advance(0);
  await expect.poll(said).toEqual([["o/r#8", "Fix", false]]);
  await page.screen.unmount();

  const down = await drawPanel(<FixButton prKey="o/r#8" />, { status: "down" });
  await expect.poll(() => fixes()[0]?.disabled).toBe(true);
  fixes()[0].click();
  await down.advance(0);
  expect(down.api.calls).toEqual([]);
});
