import { describe, expect, it } from "vitest";
import { friendlyError } from "@/lib/api";
import { isOverloadError, withTimeout } from "@/lib/llm/resilience";

const GOOGLE_BUSY =
  "Failed after 2 attempts. Last error: AI_APICallError: This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.";

describe("busy / slow provider", () => {
  it("recognises overload, rate-limit and timeout errors (worth one try on the fallback model)", () => {
    expect(isOverloadError(new Error(GOOGLE_BUSY))).toBe(true);
    expect(isOverloadError({ message: "x", statusCode: 503 })).toBe(true);
    expect(isOverloadError({ message: "Too Many Requests", statusCode: 429 })).toBe(true);
    expect(isOverloadError(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))).toBe(true);
  });

  it("does not retry real errors such as a bad key or bad request", () => {
    expect(isOverloadError({ message: "API key not valid", statusCode: 400 })).toBe(false);
    expect(isOverloadError(new Error("Schema validation failed: title: Required"))).toBe(false);
  });

  it("tells the student what actually happened", () => {
    expect(friendlyError(new Error(GOOGLE_BUSY))).toMatch(/overloaded/);
    expect(friendlyError(new Error("The operation was aborted due to timeout"))).toMatch(/too slowly/);
  });

  it("aborts a call that runs past the time limit", async () => {
    const s = withTimeout(undefined, 20);
    await new Promise((r) => setTimeout(r, 40));
    expect(s.aborted).toBe(true);
  });
});
