import { afterEach, expect, test, vi } from "vitest";

import { DRAFT } from "../../panels.harness.tsx";
import {
  type ReviewValues,
  freshValues,
  hasSomething,
  keep,
  kept,
  postLabel,
  postedText,
  toRequest,
} from "../review-state.ts";

const KEY = "o/r#1@abc123";
const fresh = () => freshValues(DRAFT);
/** The fresh values with some entries ticked, and anything else changed. */
const ticking = (ticked: string[], over: Partial<ReviewValues> = {}): ReviewValues => ({
  ...fresh(),
  ...over,
  picks: (over.picks ?? fresh().picks).map((entry) => ({
    ...entry,
    on: ticked.includes(entry.pick),
  })),
});
const request = (values: ReviewValues) => toRequest(KEY, DRAFT, values);
const stored = () => JSON.parse(sessionStorage.getItem("divination-review") ?? "null") as unknown;

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

test("a draft first shows with nothing ticked, each text as drafted, and Comment selected whatever it says", () => {
  expect(fresh()).toEqual({
    picks: [
      { pick: "summary", on: false, text: "Adds an avatar menu." },
      { pick: "0", on: false, text: "The handler is never removed." },
      { pick: "1", on: false, text: "Rename `x`." },
    ],
    event: "COMMENT",
    message: "",
  });
  expect(DRAFT.verdict).toBe("request changes"); // and still it starts as a comment
});

test("what is sent is only what is ticked and still has words in it", () => {
  expect(request(fresh())).toEqual({
    key: KEY,
    draft: DRAFT.fingerprint,
    event: "COMMENT",
    message: "",
    notes: [],
  });
  const edited = ticking(["summary", "1"], { message: "Thanks!", event: "REQUEST_CHANGES" });
  edited.picks[2].text = "Rename `x` to `count`.";
  expect(request(edited)).toEqual({
    key: KEY,
    draft: DRAFT.fingerprint,
    event: "REQUEST_CHANGES",
    message: "Thanks!",
    summary: "Adds an avatar menu.",
    notes: [{ index: 1, text: "Rename `x` to `count`." }],
  });
  // Ticked, but emptied: not sent.
  const emptied = ticking(["summary", "0"]);
  emptied.picks[0].text = "   ";
  emptied.picks[1].text = "";
  expect(request(emptied)).toEqual(request(fresh()));
});

test("what is sent names notes by index and never carries a file or a line", () => {
  const sent = request(ticking(["summary", "0", "1"]));
  expect(Object.keys(sent).toSorted()).toEqual([
    "draft",
    "event",
    "key",
    "message",
    "notes",
    "summary",
  ]);
  expect(sent.notes.map((note) => Object.keys(note).toSorted())).toEqual([
    ["index", "text"],
    ["index", "text"],
  ]);
  expect(JSON.stringify(sent)).not.toContain("src/a.ts");
});

test("the Post button says what it will send", () => {
  expect(postLabel(request(fresh()))).toBe("Post · Comment");
  expect(postLabel(request(ticking(["0"])))).toBe("Post 1 comment · Comment");
  expect(postLabel(request(ticking(["0", "1"], { event: "APPROVE" })))).toBe(
    "Post 2 comments · Approve",
  );
  expect(postLabel(request(ticking(["summary"], { event: "REQUEST_CHANGES" })))).toBe(
    "Post · Request changes",
  );
});

test("an approval may be bare; a comment or a change request must say something", () => {
  expect(hasSomething(request(fresh()))).toBe(false);
  expect(hasSomething(request(ticking([], { event: "REQUEST_CHANGES" })))).toBe(false);
  expect(hasSomething(request(ticking([], { event: "APPROVE" })))).toBe(true);
  expect(hasSomething(request(ticking([], { message: "LGTM" })))).toBe(true);
  expect(hasSomething(request(ticking([], { message: "   " })))).toBe(false);
  expect(hasSomething(request(ticking(["summary"])))).toBe(true);
  expect(hasSomething(request(ticking(["1"])))).toBe(true);
});

test("a posted review says where its notes went", () => {
  expect(postedText({ comments: 0, inBody: 0 })).toBe("Posted.");
  expect(postedText({})).toBe("Posted.");
  expect(postedText({ comments: 1, inBody: 0 })).toBe("Posted: 1 comment on a line.");
  expect(postedText({ comments: 3, inBody: 2 })).toBe(
    "Posted: 3 comments on lines, 2 in the overall comment.",
  );
});

test("what a dialog holds is kept in this tab with its draft's fingerprint, and put back on that draft", () => {
  const mine = ticking(["0"], { message: "mine", event: "APPROVE" });
  mine.picks[1].text = "edited";
  keep(KEY, DRAFT.fingerprint, mine);
  expect(stored()).toEqual({ [KEY]: { draft: DRAFT.fingerprint, ...mine } });
  expect(kept(KEY, DRAFT.fingerprint, fresh())).toEqual(mine);
  expect(localStorage.getItem("divination-review")).toBeNull(); // this tab only
});

test("a rerun draft opens clean: what was kept for the old one is ignored", () => {
  keep(KEY, DRAFT.fingerprint, ticking(["0", "1"], { message: "for the old draft" }));
  expect(kept(KEY, "fedcba9876543210", fresh())).toEqual(fresh());
});

test("each review keeps its own, and dropping one leaves the others", () => {
  keep(KEY, DRAFT.fingerprint, ticking(["0"]));
  keep("o/r#2@def456", DRAFT.fingerprint, ticking(["1"]));
  keep(KEY, DRAFT.fingerprint, null);
  expect(Object.keys(stored() as object)).toEqual(["o/r#2@def456"]);
  expect(kept(KEY, DRAFT.fingerprint, fresh())).toEqual(fresh());
  expect(kept("o/r#2@def456", DRAFT.fingerprint, fresh())).toEqual(ticking(["1"]));
});

test("junk that was kept is ignored piece by piece, never trusted", () => {
  const put = (value: unknown) =>
    sessionStorage.setItem("divination-review", JSON.stringify(value));
  for (const junk of ["{not json", "[]", "7", "null"]) {
    sessionStorage.setItem("divination-review", junk);
    expect(kept(KEY, DRAFT.fingerprint, fresh())).toEqual(fresh());
  }
  put({ [KEY]: "nope" });
  expect(kept(KEY, DRAFT.fingerprint, fresh())).toEqual(fresh());
  put({
    [KEY]: {
      draft: DRAFT.fingerprint,
      picks: [
        null,
        7,
        { pick: "0", on: "yes", text: 9 },
        { pick: "9", on: true, text: "no such note" },
      ],
      event: "MERGE",
      message: 12,
    },
  });
  // A tick must be exactly true; a text must be text; an unknown kind and a note that is not in the draft are dropped.
  expect(kept(KEY, DRAFT.fingerprint, fresh())).toEqual(fresh());
  put({ [KEY]: { draft: DRAFT.fingerprint, picks: [{ pick: "1", on: true, text: "kept" }] } });
  expect(kept(KEY, DRAFT.fingerprint, fresh()).picks[2]).toEqual({
    pick: "1",
    on: true,
    text: "kept",
  });
});

test("blocked storage keeps nothing and raises nothing", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  expect(() => keep(KEY, DRAFT.fingerprint, ticking(["0"]))).not.toThrow();
  expect(kept(KEY, DRAFT.fingerprint, fresh())).toEqual(fresh());
});
