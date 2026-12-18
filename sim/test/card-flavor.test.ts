// DEC-108: every package card carries optional flavor text (docs/audit/event-deck-audit, P-01).
// The engine never reads it. These checks keep the deck complete and the text short.
import { describe, expect, it } from "vitest";
import { kurdish } from "./kurdish-package.ts";

const cards = Object.values(kurdish.ruleset.cards);

describe("card flavor (DEC-108)", () => {
  it("covers every card", () => {
    expect(cards.length).toBeGreaterThanOrEqual(105);
    expect(cards.filter((c) => c.flavor === null).map((c) => c.id)).toEqual([]);
  });

  it("keeps each flavor between 1 and 400 characters on a single paragraph", () => {
    for (const c of cards) {
      expect(c.flavor?.length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.flavor?.length ?? 0, c.id).toBeLessThanOrEqual(400);
      expect(c.flavor, c.id).not.toMatch(/\n|"|\u201c|\u201d/);
    }
  });

  it("never repeats one flavor on two cards", () => {
    const seen = new Map<string, string>();
    for (const c of cards) {
      const text = c.flavor ?? "";
      expect(seen.get(text), `${c.id} repeats ${seen.get(text) ?? ""}`).toBeUndefined();
      seen.set(text, c.id);
    }
  });
});
