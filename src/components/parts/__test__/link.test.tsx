import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { DoneAccordion, StaleAccordion } from "../Accordion.tsx";
import { Link } from "../Link.tsx";
import { Reason } from "../Reason.tsx";

const link = () => document.querySelector("a");

test("a web link opens in a new tab, with no handle back to the dashboard", async () => {
  await render(<Link text="Change 1" url="https://git.example.com/o/r/pull/1" />);
  await expect
    .poll(() => link()?.outerHTML)
    .toBe(
      '<a href="https://git.example.com/o/r/pull/1" target="_blank" rel="noopener noreferrer">Change 1</a>',
    );
});

test("a Slack app link hands over to the app: no new tab for it", async () => {
  const url = "slack://channel?team=T02ABC&id=C1&message=200.000100";
  await render(<Link text="A thread" url={url} />);
  await expect.poll(() => link()?.getAttribute("href")).toBe(url);
  expect([link()!.target, link()!.rel]).toEqual(["", ""]);
});

test("an address that is not https or a Slack app link is not made a link", async () => {
  for (const url of [
    "javascript:alert(1)",
    "http://plain.example/",
    "https://",
    "slack://evil",
    "data:text/html,x",
    7,
    undefined,
  ]) {
    const screen = await render(<Link text="just text" url={url} />);
    await expect.element(screen.getByText("just text")).toBeVisible();
    expect(link()).toBeNull();
    await screen.unmount();
  }
});

test("markup in gathered text is drawn as text", async () => {
  const text = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  await render(<Link text={text} url="https://git.example.com/o/r/pull/1" />);
  await expect.poll(() => link()?.textContent).toBe(text);
  expect(link()!.children.length).toBe(0); // one text node, no elements
  expect(document.querySelector("img")).toBeNull();
});

test("why an item waits is its plain reason, or its parts in the order given: a name in bold, lozenges, words", async () => {
  const plain = await render(<Reason item={{ key: "1", title: "t", reason: "a & <b>" }} />);
  await expect
    .poll(() => document.querySelector(".reason")?.outerHTML)
    .toBe('<span class="reason">a &amp; &lt;b&gt;</span>');
  await plain.unmount();

  await render(
    <Reason
      item={{
        key: "1",
        title: "t",
        reason: "not drawn when there are parts",
        parts: [
          { who: "ann<b>" },
          { tag: "raised by <crew>", kind: "crew" },
          { tag: "rotation" },
          "large change & more",
        ],
      }}
    />,
  );
  await expect
    .poll(() => document.querySelector(".reason")?.outerHTML)
    .toBe(
      '<span class="reason"><strong class="who">ann&lt;b&gt;</strong> <span class="tag crew">raised by &lt;crew&gt;</span> <span class="tag">rotation</span> large change &amp; more</span>',
    );
});

test("old things and done things are folded shut, each under a line that counts them", async () => {
  await render(
    <>
      <StaleAccordion count={2}>
        <p>old</p>
      </StaleAccordion>
      <DoneAccordion count={3}>
        <p>done</p>
      </DoneAccordion>
    </>,
  );
  await expect.poll(() => document.querySelectorAll("details").length).toBe(2);
  const [stale, done] = [...document.querySelectorAll("details")];
  expect([stale.className, stale.open, stale.querySelector("summary")!.textContent]).toEqual([
    "stale",
    false,
    "Expand for stale tasks · 2",
  ]);
  expect([done.className, done.open, done.querySelector("summary")!.textContent]).toEqual([
    "stale done",
    false,
    "Done · 3",
  ]);
});
