#!/usr/bin/env node
// Copies dependency-free shared modules into the Deno Edge Functions tree so mobile, admin and
// server use the SAME validation schemas and schedule logic.
// Run after editing the source files. `--check` exits non-zero if a copy is stale (used in CI).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pairs = [
  ["packages/shared/src/validation/ai.ts", "supabase/functions/_shared/ai-schemas.ts"],
  ["packages/shared/src/utils/time.ts", "supabase/functions/_shared/time.ts"],
  ["packages/shared/src/utils/medication.ts", "supabase/functions/_shared/medication.ts"],
];

// Deno needs explicit extensions and has no access to the shared types folder.
const transform = (src) =>
  src
    .replace(
      /import type \{ ScheduleFrequency \} from "\.\.\/types\/enums";/,
      'type ScheduleFrequency = "daily" | "specific_days" | "interval" | "as_needed";',
    )
    .replace(/from "\.\/time";/g, 'from "./time.ts";');

let stale = false;
for (const [src, dst] of pairs) {
  const content = `// AUTO-COPIED from ${src} by scripts/sync-shared.mjs — do not edit.\n` + transform(readFileSync(join(root, src), "utf8"));
  if (process.argv.includes("--check")) {
    let current = "";
    try { current = readFileSync(join(root, dst), "utf8"); } catch { /* missing */ }
    if (current !== content) { console.error(`stale: ${dst}`); stale = true; }
  } else {
    writeFileSync(join(root, dst), content);
    console.log(`synced ${dst}`);
  }
}
process.exit(stale ? 1 : 0);
