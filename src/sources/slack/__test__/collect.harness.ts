import { beforeEach } from "node:test";

import { SLACK_LOCAL, slackRoutes } from "../../../../test/fixtures/slack/api.ts";
import { contextWith, fakeHttp } from "../../../../test/helpers.ts";
import type { Context, Secrets } from "../../../core/platform/types.ts";

export const token: Secrets = {
  get: async (name) => (name === "slack" ? "xoxp-sekrit" : undefined),
};

export let http: ReturnType<typeof fakeHttp>;

export let ctx: Context;

beforeEach(() => {
  http = fakeHttp(slackRoutes());
  ctx = contextWith(SLACK_LOCAL, { http, secrets: token });
});
