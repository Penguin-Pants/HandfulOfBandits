import { describe, expect, it } from "vitest";
import { tipParts } from "./tip-text.ts";

describe("tipParts", () => {
  it("splits sentences into paragraphs and lifts the closing rule cite", () => {
    const text = "Pick one option per space. Place up to 3 Troops. Or, in a Mountain space, replace 2 Police with 1 State Base (at most 2 Bases there). In one space you may pay for Civic Action (Rule 3.2.1).";
    expect(tipParts(text)).toEqual({
      paragraphs: ["Pick one option per space.", "Place up to 3 Troops.", "Or, in a Mountain space, replace 2 Police with 1 State Base (at most 2 Bases there).", "In one space you may pay for Civic Action."],
      cite: "Rule 3.2.1",
    });
  });

  it("keeps a cite with several sections and a plain text without one", () => {
    expect(tipParts("Move Troops. Roll a die (Rule 4.2.4, 7.2).").cite).toBe("Rule 4.2.4, 7.2");
    expect(tipParts("Rule 3.3.1 (Rally)")).toEqual({ paragraphs: ["Rule 3.3.1 (Rally)"], cite: null });
  });

  it("does not split inside a number or after a lowercase word", () => {
    expect(tipParts("Costs 1.5 more. Pop. of 3 at e.g. a City.").paragraphs).toEqual(["Costs 1.5 more.", "Pop. of 3 at e.g. a City."]);
  });

  it("handles empty text", () => {
    expect(tipParts("")).toEqual({ paragraphs: [], cite: null });
  });
});
