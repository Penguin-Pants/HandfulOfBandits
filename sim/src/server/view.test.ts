import { describe, expect, it } from "vitest";
import { kurdish } from "../../test/kurdish-package.ts";
import { setMarkers, setTrack, turnOf } from "../../test/board.ts";
import { boardView } from "./view.ts";

// P2-14 view model mapping: all 18 locations with counts, levels, markers and Control.
const { ruleset, data } = kurdish;

describe("boardView", () => {
  const view = boardView(ruleset, data, setMarkers(turnOf("pkk"), "bingol-tunceli", "covert", 1));

  it("maps all 23 locations at their layout with level names and Control", () => {
    expect(view.spaces).toHaveLength(23);
    expect(view.spaces.find((s) => s.id === "sirnak")).toMatchObject({ ...data.map.spaces.find((m) => m.id === "sirnak")?.layout, level: -1, levelName: "passiveOpposition", control: null, pop: 1, terrain: "mountain" });
    expect(view.spaces.find((s) => s.id === "kdp-zone")).toMatchObject({ level: null, levelName: null, control: null });
    expect(view.spaces.find((s) => s.id === "hakkari")?.control).toBe("state");
  });

  it("lists pieces by face with shape, variant and emblem on its face only (DEC-29, DEC-30)", () => {
    const sirnak = view.spaces.find((s) => s.id === "sirnak");
    expect(sirnak?.pieces).toEqual([
      { piece: "troops", faction: "state", face: "default", count: 2, shape: "cube", colorVariant: "base", emblem: null, isBase: false },
      { piece: "police", faction: "state", face: "default", count: 1, shape: "cube", colorVariant: "light", emblem: null, isBase: false },
      { piece: "guerrilla", faction: "pkk", face: "underground", count: 2, shape: "octagon", colorVariant: "base", emblem: null, isBase: false },
      { piece: "pkkBase", faction: "pkk", face: "default", count: 1, shape: "disc", colorVariant: "base", emblem: null, isBase: true },
    ]);
    expect(view.spaces.find((s) => s.id === "elazig")?.pieces.find((p) => p.piece === "stateBase")?.emblem).toBe("crescentStar");
  });

  it("marks hidden markers, and fills the status bar from the server", () => {
    expect(view.spaces.find((s) => s.id === "bingol-tunceli")?.markers).toEqual([{ marker: "covert", side: "default", count: 1, hidden: true }]);
    expect(view.status).toMatchObject({ campaign: "C1", scores: { state: 21, pkk: 6 }, thresholds: { state: 49, pkk: 32 }, margins: { state: -28, pkk: -26 }, harmLimit: 6, active: "pkk" });
    expect(view.status.tracks.find((t) => t.id === "legitimacy")).toEqual({ id: "legitimacy", display: "Legitimacy", value: 10, min: 0, max: 20 });
    expect(view.status.tracks.find((t) => t.id === "ceasefire")?.steps).toEqual(["none", "declared", "reciprocalRestraint"]);
    // 31 domestic and 8 external links (doc 56 IR-02: 3 Iran links).
    expect(view.links).toHaveLength(39);
  });

  it("offers closure filing only when the State may file (07 s6.3)", () => {
    expect(view.status.closureFiling).toBe(false);
    const open = setMarkers(setTrack(turnOf("state"), "legalSpace", "open"), "diyarbakir-city", "office", 1);
    expect(boardView(ruleset, data, open).status.closureFiling).toBe(true);
  });
});
