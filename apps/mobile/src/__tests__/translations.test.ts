import { bn, en, missingKeys } from "@medibox/shared";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Every literal t("…") key used in the app must exist in the English dictionary.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}
const has = (obj: unknown, key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj) !== undefined;

describe("translations", () => {
  it("Bangla is complete", () => expect(missingKeys(bn)).toEqual([]));
  it("all static keys used in screens exist", () => {
    const missing: string[] = [];
    for (const f of files(join(__dirname, ".."))) {
      if (f.includes("__tests__")) continue;
      for (const m of readFileSync(f, "utf8").matchAll(/\bt\("([a-zA-Z0-9_.]+)"/g)) {
        if (!has(en, m[1]!)) missing.push(`${f}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
