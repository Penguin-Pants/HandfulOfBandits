import { describe, expect, it } from "vitest";
import { kurdish } from "./kurdish-package.ts";

// P-04 (docs/audit/event-deck-audit/F-deck-mechanical-assessment.md, Europe saturation).
// Decision: see the DEC entry in docs/prototype/13-design-decisions.md.
const cards = kurdish.ruleset.cards;

const KEEP = ["DK-012", "DK-023", "DK-028", "DK-060", "DK-064", "DK-066", "DK-068", "DK-069", "DK-072", "DK-085", "DK-086", "DK-092", "DK-093", "DK-101", "DK-108"];

// DK-101 and DK-108 are designer-approved new cards (2026-12-19, DEC-113). Their shaded sides raise Europe, so the count is 15.

// These four raise Europe in the ceasefire.declare procedure, not in an adjustTrack effect.
// P-04 does not list them, so they stay unchanged. The designer must confirm (see PR notes).
const DECLARE = ["DK-056", "DK-073", "DK-088", "DK-097"];

// Find adjustTrack on europe with a positive delta at any depth.
function raisesEurope(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(raisesEurope);
  if (node === null || typeof node !== "object") return false;
  const n = node as Record<string, unknown>;
  if (n.type === "adjustTrack" && n.track === "europe" && typeof n.delta === "number" && n.delta > 0) return true;
  return Object.values(n).some(raisesEurope);
}

describe("P-04 Europe +1 cut", () => {
  it("15 shaded sides raise Europe, and DK-054 Serhildan keeps its unshaded raise", () => {
    const shaded = Object.values(cards)
      .filter((c) => c.shaded != null && raisesEurope(c.shaded.effects))
      .map((c) => c.id)
      .sort();
    expect(shaded).toEqual(KEEP);
    expect(raisesEurope(cards["DK-054"]?.unshaded?.effects)).toBe(true);
  });

  it("no shaded text names Europe +1 except on the 15 kept cards", () => {
    for (const c of Object.values(cards)) {
      const has = /Europe \+1/.test(c.shaded?.text ?? "");
      expect(has, c.id).toBe(KEEP.includes(c.id) || DECLARE.includes(c.id));
    }
  });

  it("replaced sides carry the new effects and text", () => {
    expect(cards["DK-014"]?.shaded?.text).toBe("Documentation begins: PKK Resources +1.");
    expect(cards["DK-014"]?.shaded?.effects).toEqual([{ type: "adjustTrack", track: "resources.pkk", delta: 1 }]);
    expect(cards["DK-051"]?.shaded?.effects).toEqual([{ type: "adjustTrack", track: "resources.pkk", delta: 2 }]);
    expect(cards["DK-053"]?.shaded?.text).toContain("Then Legitimacy -2.");
    expect(cards["DK-053"]?.shaded?.effects.at(-1)).toEqual({ type: "adjustTrack", track: "legitimacy", delta: -2 });
    expect(JSON.stringify(cards["DK-100"]?.shaded?.effects)).toContain('"track":"resources.pkk","delta":2');
  });
});
