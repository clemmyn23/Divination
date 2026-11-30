import { HOST, githubRoutes } from "../../../../test/fixtures/github/api.ts";
import { contextWith, fakeExec, fakeHttp } from "../../../../test/helpers.ts";

export function setup(routes = githubRoutes(), local: object = {}) {
  const http = fakeHttp(routes);
  const exec = fakeExec({ "gh auth token": { stdout: "tok-123\n" } });
  const ctx = contextWith({ github: { host: HOST }, ...local }, { http, exec });
  return { ctx, http, exec };
}
