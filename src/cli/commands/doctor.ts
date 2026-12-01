import { enabledSources } from "../../core/pipeline/sources.ts";
import type { Check, Source } from "../../core/pipeline/types.ts";
import type { Context } from "../../core/platform/types.ts";
import { errorMessage } from "../../core/util/text.ts";
import type { Command } from "../main.ts";

/** `doctor` asks every enabled source what it needs and whether it has it. */
export function doctorCommand(getCtx: () => Context, all: Source<any>[]): Command {
  return {
    summary: "doctor: check each source's access and settings",
    async run() {
      const ctx = getCtx();
      let failed = false;
      for (const source of enabledSources(ctx.config, all)) {
        let checks: Check[];
        try {
          checks = await source.doctor(ctx);
        } catch (e) {
          checks = [{ name: "doctor", ok: false, detail: errorMessage(e) }];
        }
        console.log(source.title);
        for (const check of checks) {
          console.log(`  ${check.ok ? "✓" : "✗"} ${check.name}: ${check.detail}`);
          if (!check.ok) {
            failed = true;
            if (check.fix) {
              console.log(`    fix: ${check.fix}`);
            }
          }
        }
      }
      return failed ? 1 : 0;
    },
  };
}
