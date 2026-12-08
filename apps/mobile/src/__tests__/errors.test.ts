import { errorKey } from "@/lib/errors";

describe("errorKey", () => {
  it("maps network failures", () => {
    expect(errorKey({ message: "Network request failed" })).toBe("errors.network");
    expect(errorKey({ code: "network" })).toBe("errors.network");
  });
  it("maps auth and permission errors", () => {
    expect(errorKey({ message: "Invalid login credentials" })).toBe("auth.invalidCredentials");
    expect(errorKey({ code: "42501" })).toBe("errors.forbidden");
    expect(errorKey({ code: "account_suspended" })).toBe("auth.suspended");
  });
  it("maps AI and rate limit errors", () => {
    expect(errorKey({ code: "ai_unavailable" })).toBe("errors.aiUnavailable");
    expect(errorKey({ status: 429 })).toBe("errors.rateLimited");
  });
  it("never leaks raw messages", () => {
    expect(errorKey(new Error("duplicate key value violates unique constraint"))).toBe("errors.generic");
    expect(errorKey(null)).toBe("errors.generic");
  });
});
