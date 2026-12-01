import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { ActivityLog } from "../ActivityLog.tsx";
import { $ } from "./shell.harness.tsx";

/** A stand-in for the server's stream: a test says what arrives on it. */
class FakeStream extends EventTarget {
  static opened: FakeStream[] = [];
  closed = false;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = url;
    FakeStream.opened.push(this);
  }
  close() {
    this.closed = true;
  }
  send(type: string, data?: object) {
    this.dispatchEvent(
      data === undefined ? new Event(type) : new MessageEvent(type, { data: JSON.stringify(data) }),
    );
  }
}

const connect = (url: string) => new FakeStream(url) as unknown as EventSource;
const stream = () => FakeStream.opened.at(-1)!;
const at = Date.parse("2026-11-25T03:15:09Z");
const text = () => $("#activity-lines").textContent;
const live = () => $("#activity-live").textContent;

const nothing = () => {};

function Log({ open, onClose = nothing }: { open: boolean; onClose?: () => void }) {
  return <ActivityLog open={open} onClose={onClose} stream={connect} />;
}

test("closed, the log follows nothing and shows nothing", async () => {
  FakeStream.opened = [];
  await render(<Log open={false} />);
  await expect.poll(() => $("#activity-log")).not.toBeNull();
  expect([$<HTMLDialogElement>("#activity-log").open, text(), live()]).toEqual([false, "", ""]);
  expect(FakeStream.opened).toEqual([]);
});

test("open, the log is a modal that follows the server's activity stream, newest last", async () => {
  await render(<Log open />);
  await expect.poll(() => $<HTMLDialogElement>("#activity-log")?.open).toBe(true);
  expect($("#activity-log").matches(":modal")).toBe(true);
  expect(stream().url).toBe("/api/activity/stream");
  expect(live()).toBe("connecting…");

  stream().send("open");
  await expect.poll(live).toBe("● live");
  stream().send("line", { id: 1, at, level: "info", text: "collected slack" });
  stream().send("line", { id: 2, at, level: "error", text: "fix failed" });
  await expect
    .poll(() =>
      text()
        .split("\n")
        .map((l) => l.slice(9)),
    )
    .toEqual([" collected slack", "! fix failed"]);
});

test("a line Claude is still writing grows in place", async () => {
  await render(<Log open />);
  await expect.poll(() => FakeStream.opened.length).toBeGreaterThan(0);
  stream().send("line", { id: 1, at, level: "info", text: "Claude: " });
  stream().send("more", { id: 1, text: "reading " });
  stream().send("more", { id: 1, text: "the diff" });
  await expect.poll(() => text().slice(9)).toBe(" Claude: reading the diff");
});

test("an empty log says so, and the log says whether it is live", async () => {
  await render(<Log open />);
  await expect.poll(text).toBe("Nothing has happened since the server started.");
  stream().send("open");
  await expect.poll(live).toBe("● live");
  // The stream drops: the browser reconnects by itself, and what was read stays.
  stream().send("error");
  await expect.poll(live).toBe("reconnecting…");
  stream().send("open");
  await expect.poll(live).toBe("● live");
});

test("with the server down the log opens all the same, and says it cannot be read", async () => {
  await render(<Log open />);
  await expect.poll(() => FakeStream.opened.length).toBeGreaterThan(0);
  stream().send("error"); // failed before it ever connected
  await expect.poll(live).toBe("not connected");
  expect(text()).toBe("The server is not running, so there is no log to show.");
});

test("closing the log stops following it; opening it again starts afresh", async () => {
  const screen = await render(<Log open />);
  await expect.poll(() => FakeStream.opened.length).toBeGreaterThan(0);
  const first = stream();
  first.send("line", { id: 1, at, level: "info", text: "first time" });
  await expect.poll(text).toContain("first time");

  await screen.rerender(<Log open={false} />);
  await expect.poll(() => first.closed).toBe(true);
  expect([text(), live()]).toEqual(["", ""]);

  await screen.rerender(<Log open />);
  await expect.poll(() => stream()).not.toBe(first);
  expect(text()).toBe("Nothing has happened since the server started.");
});

test("the Close button and Escape both report that the log was closed", async () => {
  let closed = 0;
  await render(<Log open onClose={() => closed++} />);
  await expect.poll(() => $<HTMLDialogElement>("#activity-log")?.open).toBe(true);
  $("#activity-close").click();
  expect(closed).toBe(1);
  $<HTMLDialogElement>("#activity-log").close(); // what Escape does
  await expect.poll(() => closed).toBe(2);
});

test("the log stays on the newest line unless I have scrolled up to read", async () => {
  await render(<Log open />);
  await expect.poll(() => FakeStream.opened.length).toBeGreaterThan(0);
  const box = $("#activity-lines");
  box.style.cssText = "display:block;height:60px;overflow:auto;margin:0";
  const send = (from: number, to: number) => {
    for (let id = from; id <= to; id++) {
      stream().send("line", { id, at, level: "info", text: `line ${id}` });
    }
  };
  send(1, 40);
  await expect.poll(text).toContain("line 40");
  expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
  expect(box.scrollTop + box.clientHeight).toBe(box.scrollHeight);

  box.scrollTop = 0;
  send(41, 60);
  await expect.poll(text).toContain("line 60");
  expect(box.scrollTop).toBe(0);
});
