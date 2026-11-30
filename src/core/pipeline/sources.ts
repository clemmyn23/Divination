import { ConfigError } from "../config/load.ts";
import type { Config } from "../config/types.ts";
import { readJson } from "../platform/store.ts";
import type { Context } from "../platform/types.ts";
import type { Envelope, Source } from "./types.ts";

/** The sources named in `config.sources`, in that order. */
export function enabledSources(config: Config, all: Source<any>[]): Source<any>[] {
  return config.sources.map((id) => {
    const source = all.find((s) => s.id === id);
    if (!source) {
      const known = all.map((s) => s.id).join(", ") || "none";
      throw new ConfigError(
        `config problems:\n- sources names "${id}", which is not a known source (known: ${known})`,
      );
    }
    return source;
  });
}

/** The last envelope written for a source, or a "never collected" one. */
export function readEnvelope(source: Source<any>, ctx: Context): Envelope<unknown> {
  return readJson<Envelope<unknown>>(ctx.paths.data(source.id), {
    source: source.id,
    ok: false,
    error: "never collected",
    collectedAt: 0,
    attemptedAt: 0,
    data: null,
  });
}
