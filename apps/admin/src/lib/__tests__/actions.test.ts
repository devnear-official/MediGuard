import { hospitalSchema, roleCan } from "@medibox/shared";
import { describe, expect, it } from "vitest";
import { dbError, formObject, parseForm } from "../actions";

describe("formObject", () => {
  it("collects values, arrays and checkbox booleans, ignoring Next internals", () => {
    const fd = new FormData();
    fd.append("name", "X");
    fd.append("tags", "a");
    fd.append("tags", "b");
    fd.append("is_active", "on");
    fd.append("$ACTION_ID_123", "x");
    expect(formObject(fd, ["tags"], ["is_active", "is_verified"])).toEqual({ name: "X", tags: ["a", "b"], is_active: true, is_verified: false });
  });
});

describe("parseForm", () => {
  it("returns English messages for invalid input", () => {
    const r = parseForm(hospitalSchema, { name_en: "A", facility_type: "clinic", division: "Dhaka", district: "Dhaka", address: "x", latitude: "50", longitude: "90" });
    expect(r.error?.ok).toBe(false);
    expect(r.error?.errors?.latitude).toBe("Value is out of range");
  });
  it("coerces numeric strings for valid input", () => {
    const r = parseForm(hospitalSchema, { name_en: "Demo", facility_type: "clinic", division: "Dhaka", district: "Dhaka", address: "Road 1", latitude: "23.7", longitude: "90.4" });
    expect(r.data?.latitude).toBe(23.7);
  });
});

describe("dbError", () => {
  it("never exposes raw database messages", () => {
    expect(dbError({ code: "42501", message: "new row violates row-level security policy" }).message).toMatch(/not allowed/);
    expect(dbError({ code: "XX000", message: "internal detail" }).message).toBe("Something went wrong. Please try again.");
  });
});

describe("role capabilities (UI mirror of database rules)", () => {
  it("only medical reviewers and super admins review content", () => {
    expect(roleCan(["content_manager"], "reviewContent")).toBe(false);
    expect(roleCan(["medical_reviewer"], "reviewContent")).toBe(true);
  });
  it("support staff cannot manage roles or view audit logs", () => {
    expect(roleCan(["support_staff"], "manageRoles")).toBe(false);
    expect(roleCan(["support_staff"], "viewAuditLogs")).toBe(false);
    expect(roleCan(["support_staff"], "moderateDonors")).toBe(true);
  });
});
