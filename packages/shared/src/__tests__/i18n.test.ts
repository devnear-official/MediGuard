import { describe, expect, it } from "vitest";
import { bn, en, missingKeys, translate } from "../i18n";

describe("i18n", () => {
  it("Bangla has every English key", () => {
    expect(missingKeys(bn)).toEqual([]);
  });
  it("interpolates with Bangla digits", () => {
    expect(translate("bn", "medicines.daysLeft", { n: 5 })).toBe("আর ৫ দিন চলবে");
    expect(translate("en", "medicines.daysLeft", { n: 5 })).toBe("5 days left");
  });
  it("falls back to the key for unknown strings", () => {
    expect(translate("bn", "does.not.exist")).toBe("does.not.exist");
  });
  it("every validation message used by schemas exists", () => {
    for (const k of Object.keys(en.validation)) {
      expect(translate("bn", `validation.${k}`)).not.toBe(`validation.${k}`);
    }
  });
});
