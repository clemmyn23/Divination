import { expect, test } from "vitest";

import type { SlackAlertsBody, SlackThreadsBody } from "../../../../sources/slack/model.ts";
import { $, $$, drawPanel, texts, thread } from "../../panels.harness.tsx";
import { AlertsPanel } from "../AlertsPanel.tsx";
import { SlackPanel } from "../SlackPanel.tsx";

const threads = (over: Partial<SlackThreadsBody> = {}): SlackThreadsBody => ({
  summarise: false,
  groups: [],
  done: [],
  ...over,
});

test("each group is a section I can fold shut, named after the group, holding its threads", async () => {
  await drawPanel(
    <SlackPanel
      body={threads({
        groups: [
          { name: 'A "b" <c>', threads: [thread("First"), thread("Second")] },
          { name: "Posted in", threads: [thread("Third")] },
        ],
      })}
    />,
    {},
    {},
    "slack",
  );
  await expect.poll(() => $$("details.fold").length).toBe(2);
  expect(
    $$<HTMLDetailsElement>("details.fold").map((d) => [
      d.dataset.fold,
      d.open,
      d.querySelector("h3.group")!.textContent,
    ]),
  ).toEqual([
    ['A "b" <c>', true, 'A "b" <c>'],
    ["Posted in", true, "Posted in"],
  ]);
  expect($$("details.fold").map((d) => d.querySelectorAll("ul.items > li").length)).toEqual([2, 1]);
});

test("each thread is a linked title, one meta line and a tick; one waiting on me is marked", async () => {
  await drawPanel(
    <SlackPanel
      body={threads({
        groups: [
          {
            name: "Team",
            threads: [
              thread("Sam, can you <confirm>?", {
                needsYou: true,
                meta: ["#team-dev", "Sam, Ana", "4", "mentioned you"],
              }),
              thread("Quiet one"),
            ],
          },
        ],
      })}
    />,
  );
  await expect.poll(() => $$("li.item").length).toBe(2);
  const [first, second] = $$("li.item");
  expect([first.className, second.className]).toEqual(["item thread needs-you", "item thread"]);
  expect([...first.children].map((el) => el.tagName)).toEqual(["A", "P", "BUTTON"]);
  expect(first.querySelector("a")!.textContent).toBe("Sam, can you <confirm>?");
  expect(first.querySelector("p.meta")!.textContent).toBe(
    "#team-dev · Sam, Ana · 4 · mentioned you",
  );
  expect(first.querySelector<HTMLElement>("button.tick")!.dataset.done).toBe(
    "slack:C1:Sam, can you <confirm>?",
  );
});

test("the summarise button is there only when the panel says a thread has no summary", async () => {
  const none = await drawPanel(
    <SlackPanel body={threads({ groups: [{ name: "Team", threads: [thread("x")] }] })} />,
  );
  await expect.poll(() => $$("li.item").length).toBe(1);
  expect($("button[data-enrich]")).toBeNull();
  await none.screen.unmount();

  const page = await drawPanel(
    <SlackPanel
      body={threads({ summarise: true, groups: [{ name: "Team", threads: [thread("x")] }] })}
    />,
  );
  await expect.poll(() => $<HTMLButtonElement>("button[data-enrich]")?.disabled).toBe(false);
  expect([
    $("button[data-enrich]").dataset.enrich,
    $("button[data-enrich]").dataset.key,
    $("button[data-enrich]").textContent,
  ]).toEqual(["slack-summary", "all", "Summarise threads"]);
  expect($("#body").firstElementChild).toBe($("button[data-enrich]")); // above the groups
  $("button[data-enrich]").click();
  await page.advance(0);
  expect(page.api.calls).toEqual([{ name: "enrich", args: ["slack-summary", "all", false] }]);
});

test("a quiet day is one line; and when every thread is ticked off the panel says so above the folded ones", async () => {
  const quiet = await drawPanel(
    <SlackPanel body={threads({ quiet: "Nothing new in Slack today." })} />,
  );
  await expect
    .poll(() => $("#body")?.innerHTML)
    .toBe('<p class="quiet">Nothing new in Slack today.</p>');
  await quiet.screen.unmount();

  await drawPanel(
    <SlackPanel
      body={threads({
        quiet: "Nothing left in Slack today.",
        done: [thread("Done one", { done: true })],
      })}
    />,
  );
  await expect.poll(() => $("details.stale.done summary")?.textContent).toBe("Done · 1");
  expect([...$("#body").children].map((el) => el.className)).toEqual(["quiet", "stale done"]);
  expect($("details.done button.tick").dataset.state).toBe("done");
});

const alerts = (over: Partial<SlackAlertsBody> = {}): SlackAlertsBody => ({
  none: false,
  channels: [],
  quiet: [],
  done: [],
  ...over,
});
const row = (
  title: string,
  count: number,
  state: "firing" | "resolved" | "info",
  done = false,
) => ({
  count,
  title,
  url: "https://w.slack.com/archives/C2/p1",
  state,
  doneKey: `alert:C2:${title}`,
  done,
});

test("the alerts panel is drawn element for element as it always was", async () => {
  await drawPanel(
    <AlertsPanel
      body={alerts({
        channels: [{ name: "svc-alerts", rows: [row("Triggered: 5xx <rate>", 3, "firing")] }],
        quiet: ["#usage-reports", "#crm-alerts"],
      })}
    />,
    { status: "down" },
    {},
    "alerts",
  );
  await expect
    .poll(() => $("#body")?.innerHTML)
    .toBe(
      '<h4 class="conv">#svc-alerts</h4>' +
        '<ul class="alert-rows"><li class="alert state-firing"><span class="times">×3</span> ' +
        '<a href="https://w.slack.com/archives/C2/p1" target="_blank" rel="noopener noreferrer">Triggered: 5xx &lt;rate&gt;</a> ' +
        '<span class="state">firing</span>' +
        '<button type="button" class="tick" data-done="alert:C2:Triggered: 5xx &lt;rate&gt;" data-state="open" title="Mark as done" aria-label="Mark as done" disabled="">✓</button>' +
        "</li></ul>" +
        '<p class="quiet">Quiet today: #usage-reports, #crm-alerts</p>',
    );
});

test("each alert channel lists its rows; done rows fold away under their own count", async () => {
  await drawPanel(
    <AlertsPanel
      body={alerts({
        channels: [
          { name: "svc-alerts", rows: [row("A", 3, "firing"), row("B", 1, "resolved")] },
          { name: "journey-alerts", rows: [row("C", 7, "info")] },
        ],
        done: [row("D", 2, "resolved", true)],
      })}
    />,
  );
  await expect.poll(() => texts("h4.conv")).toEqual(["#svc-alerts", "#journey-alerts"]);
  expect($$("#body > ul.alert-rows").map((ul) => ul.children.length)).toEqual([2, 1]);
  expect($$("#body > ul.alert-rows li").map((li) => li.className)).toEqual([
    "alert state-firing",
    "alert state-resolved",
    "alert state-info",
  ]);
  expect($("details.stale.done summary").textContent).toBe("Done · 1");
  expect($("details.done ul.alert-rows li").textContent).toContain("×2");
});

test("with no alert channels, or none firing, the alerts panel still says something", async () => {
  const none = await drawPanel(<AlertsPanel body={alerts({ none: true })} />);
  await expect
    .poll(() => $("#body")?.innerHTML)
    .toBe('<p class="quiet">No alert channels are set up.</p>');
  await none.screen.unmount();
  await drawPanel(<AlertsPanel body={alerts({ quiet: ["#svc-alerts", "#usage-reports"] })} />);
  await expect
    .poll(() => $("#body")?.innerHTML)
    .toBe('<p class="quiet">Quiet today: #svc-alerts, #usage-reports</p>');
});
