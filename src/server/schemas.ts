// The shape of everything a page may send. A server function refuses, before its handler
// runs, anything that does not fit. The runtime checks again what it is given: these
// are the first line, not the only one.

import { z } from "zod";

/** One of my PRs (`owner/repo#number`), or every fixable one. */
export const FIX_KEY = /^(?:all|[\w.-]+\/[\w.-]+#\d{1,9})$/;
/** A drafted review: `owner/repo#number@commit`. */
const REVIEW_KEY = /^([\w.-]+\/[\w.-]+)#(\d{1,9})@([0-9A-Za-z]{1,64})$/;
/** The longest key a done mark may have. The store holds the same limit. */
const DONE_KEY_MAX = 400;

/** The name of something: a source, an enricher, an item. */
const name = z.string().min(1).max(300);
/** Words of mine or of a draft: a message, a summary, a note. */
const words = z.string().max(10_000);

export const liveInput = z.object({ on: z.boolean() });
export const sourceInput = z.object({ source: name });
export const readsInput = z.object({ source: name, on: z.boolean() });
export const enrichInput = z.object({ enricher: name, key: name, again: z.boolean().optional() });
export const doneInput = z.object({ key: z.string().min(1).max(DONE_KEY_MAX), done: z.boolean() });
export const fixInput = z.object({ key: z.string().max(300).regex(FIX_KEY) });

/**
 * A review to post. A note is named by its place in the stored draft and carries only its
 * text: the file and the line it goes on are read from that draft on the server, so the
 * page has no way to say where a comment lands.
 */
export const reviewInput = z.object({
  key: z.string().max(300).regex(REVIEW_KEY),
  /** The fingerprint of the draft the dialog was drawn from. */
  draft: z.string().regex(/^[0-9a-f]{16}$/),
  event: z.enum(["COMMENT", "APPROVE", "REQUEST_CHANGES"]),
  message: words.default(""),
  summary: words.optional(),
  notes: z
    .array(z.object({ index: z.number().int().min(0), text: words }))
    .max(100)
    .default([]),
});

export type ReviewInput = z.infer<typeof reviewInput>;
