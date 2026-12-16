import { describe, expect, it } from "vitest";
import { isBusyError } from "@/lib/llm/busy";
import { quickClarify } from "@/lib/pipeline/quick-clarify";

describe("busy provider", () => {
  it("recognises overload, rate limit and timeout errors, and nothing else", () => {
    expect(isBusyError(new Error("This model is currently experiencing high demand"))).toBe(true);
    expect(isBusyError({ message: "Failed", statusCode: 503 })).toBe(true);
    expect(
      isBusyError({ message: "Failed after 2 attempts", lastError: { statusCode: 429 } }),
    ).toBe(true);
    expect(isBusyError(new Error("The AI timed out"))).toBe(true);
    expect(isBusyError(new Error("Invalid API key"))).toBe(false);
  });
});

describe("quick clarify", () => {
  it.each([
    "derivative of x^2 sin x",
    "why is v = u + at",
    "balance H2 + O2 → H2O",
    "∫ x dx",
    "what is dy/dx",
    "CaCO3 -> CaO + CO2",
  ])("starts at once: %s", (d) => expect(quickClarify(d)?.status).toBe("clear"));
  it.each([
    "explain derivation",
    "why is the sky blue",
    "who won the world cup",
    "how do I log in to my account",
    "what is a mole",
    "Newton's second law",
  ])("asks the AI: %s", (d) => expect(quickClarify(d)).toBeNull());
});
