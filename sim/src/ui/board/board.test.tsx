// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { turnOf } from "../../../test/board.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { boardView } from "../../server/view.ts";
import { Forces } from "../status/Forces.tsx";
import { StatusBar } from "../status/StatusBar.tsx";
import { TrackCard } from "../status/TrackCard.tsx";
import { setMarkers, setPieces } from "../../../test/board.ts";
import { changedSpaces } from "../play/Play.tsx";
import { Board, Legend, SpaceDetail } from "./Board.tsx";
import { withoutHidden } from "./markers.tsx";
import { ATLAS } from "./atlas-data.ts";
import { isInset, regionCells, voronoi } from "./region.ts";

// P2-14: the board draws every location from the server view model; selection and detail card.
afterEach(cleanup);
// Pinned so the group tests do not follow setup changes: 3 Guerrillas in the KDP Zone.
const start = setPieces(turnOf("pkk"), "kdp-zone", "guerrilla", 3);
const view = boardView(kurdish.ruleset, kurdish.data, start);

describe("Board", () => {
  it("draws 22 selectable locations and the Europe track", () => {
    render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    expect(screen.getAllByRole("button")).toHaveLength(22);
    expect(screen.getByLabelText("3 Guerrillas, Underground")).toBeTruthy();
  });

  it("selects on click and adds with Shift", () => {
    const onSelect = vi.fn();
    render(<Board view={view} selected={["sirnak"]} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Hakkari" }), { shiftKey: true });
    expect(onSelect).toHaveBeenCalledWith("hakkari", true);
    expect(screen.getByRole("button", { name: "Şırnak" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("draws the selected border above every area border, so no neighbor covers it", () => {
    const { container } = render(<Board view={view} selected={["sirnak"]} onSelect={vi.fn()} />);
    const ring = container.querySelector(".atlas-selected[data-of='sirnak']");
    const lastArea = [...container.querySelectorAll(".map-space")].at(-1);
    if (ring === null || lastArea === undefined) throw new Error("selected ring");
    expect(lastArea.compareDocumentPosition(ring) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ring.getAttribute("pointer-events")).toBe("none");
    expect(container.querySelectorAll(".atlas-selected[data-of='hakkari']")).toHaveLength(0);
  });

  it("draws each piece of a small group one by one and keeps the group label", () => {
    render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    const group = screen.getByLabelText("3 Guerrillas, Underground");
    expect(group.querySelectorAll("image")).toHaveLength(3);
    expect(group.querySelector(".map-count")).toBeNull();
  });

  it("shows the detail card and the status bar", () => {
    const sirnak = view.spaces.find((s) => s.id === "sirnak");
    if (sirnak === undefined) throw new Error("sirnak");
    render(
      <>
        <SpaceDetail space={sirnak} />
        <StatusBar view={view} />
      </>,
    );
    expect(screen.getByText("Level: Passive Opposition · Control: none")).toBeTruthy();
    expect(screen.getByText(/Underground Guerrilla/)).toBeTruthy();
    expect(screen.queryByLabelText("Scores")).toBeNull();
    expect(screen.queryByLabelText("State score")).toBeNull();
    expect(screen.queryByLabelText("PKK score")).toBeNull();
    expect(screen.getByText("State 21/49")).toBeTruthy();
  });
});

describe("map geometry", () => {
  it("gives every located space its projected area; Western Cities and Europe move to the ribbon", () => {
    const cells = regionCells(view.spaces);
    for (const s of view.spaces) {
      const cell = cells.domestic.get(s.id) ?? cells.external.get(s.id);
      if (isInset(s)) {
        expect(cell).toBeUndefined();
        continue;
      }
      expect(cell?.length ?? 0).toBeGreaterThanOrEqual(3);
      const label = ATLAS.spaces[s.id]?.labels[0];
      expect(label).toBeDefined();
      if (label === undefined) continue;
      const xs = (cell ?? []).map(p => p[0]);
      const ys = (cell ?? []).map(p => p[1]);
      expect(label.x).toBeGreaterThanOrEqual(Math.min(...xs));
      expect(label.x).toBeLessThanOrEqual(Math.max(...xs));
      expect(label.y).toBeGreaterThanOrEqual(Math.min(...ys));
      expect(label.y).toBeLessThanOrEqual(Math.max(...ys));
    }
    expect(view.spaces.filter(isInset).map((s) => s.id).sort()).toEqual(["europe", "western-cities"]);
  });

  it("falls back to one unclipped diagram for a session stored with the old schematic layout", () => {
    const old = { ...view, spaces: view.spaces.map((s) => (s.id === "hakkari" ? { ...s, x: 820, y: 520 } : s)) };
    const cells = regionCells(old.spaces);
    expect(cells.geographic).toBe(false);
    expect(cells.external.size).toBe(0);
    expect(cells.domestic.has("kdp-zone")).toBe(true);
    expect(regionCells(view.spaces).geographic).toBe(true);
    render(<Board view={old} selected={[]} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Hakkari" }).querySelector("path")?.getAttribute("clip-path")).toBeNull();
    expect(screen.getByRole("meter", {name:"Europe track"}).querySelectorAll("circle")).toHaveLength(6);
  });

  it("splits the plane on the bisector of two sites", () => {
    const cells = voronoi([{ id: "a", at: [300, 350] }, { id: "b", at: [700, 350] }]);
    expect(Math.max(...(cells.get("a") ?? []).map((p) => p[0]))).toBeCloseTo(500);
    expect(Math.min(...(cells.get("b") ?? []).map((p) => p[0]))).toBeCloseTo(500);
  });
});

describe("change outline", () => {
  it("lists only the spaces an action changed and outlines them on the board", () => {
    const after = boardView(kurdish.ruleset, kurdish.data, setPieces(start, "bingol-tunceli", "guerrilla", 1));
    expect(changedSpaces(view, after)).toEqual(["bingol-tunceli"]);
    render(<Board view={after} selected={[]} onSelect={vi.fn()} changed={["bingol-tunceli"]} />);
    expect(screen.getByRole("button", { name: "Bingöl-Tunceli" }).querySelector('[stroke-width="4"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Şırnak" }).querySelector('[stroke-width="4"]')).toBeNull();
  });

  it("shows a legend entry for each piece on the board", () => {
    render(<Legend view={view} />);
    expect(screen.getByLabelText("Legend").textContent).toMatch(/Guerrilla \(Underground\)/);
  });
});

describe("victory track and forces", () => {
  it("shows the victory track as one line with no scale popover (DEC-94)", () => {
    render(<StatusBar view={view} />);
    expect(document.querySelector(".victory-summary")?.textContent).toBe("Victory track State 21/49 | PKK 6/32");
    expect(document.querySelector(".status-line details")).toBeNull();
    expect(screen.queryByLabelText("Victory track scale")).toBeNull();
  });

  it("lists each piece type on the map, Available and out of play", () => {
    render(<Forces view={view} />);
    const guards = view.forces.find((f) => f.piece === "guards");
    expect(guards?.outOfPlay).toBeGreaterThan(0);
    expect(screen.getByLabelText("State forces").textContent).toContain(`Village Guard00${String(guards?.outOfPlay)}`);
    const total = view.forces.find((f) => f.piece === "guerrilla");
    expect((total?.onMap ?? 0) + (total?.available ?? 0) + (total?.outOfPlay ?? 0)).toBe(30);
  });
});

describe("map markers", () => {
  it("draws a level marker for Support or Opposition and a chip per space marker", () => {
    const marked = boardView(kurdish.ruleset, kurdish.data, setMarkers(setMarkers(turnOf("pkk"), "sirnak", "coercion", 2), "sirnak", "displacement", 1, "old"));
    const sirnak = marked.spaces.find(s => s.id === "sirnak");
    if (sirnak === undefined) throw new Error("sirnak");
    render(<><Board view={marked} selected={[]} onSelect={vi.fn()} /><SpaceDetail space={sirnak} /></>);
    expect(screen.getByRole("button", { name: "Şırnak" }).ownerDocument.querySelectorAll("[aria-label=\"Passive Opposition\"]").length).toBe(marked.spaces.filter((s) => s.levelName === "passiveOpposition").length);
    expect(screen.getByLabelText("Şırnak detail").textContent).toContain("2 Coercion");
    expect(screen.getByLabelText("Şırnak detail").textContent).toContain("1 Displacement (Old)");
    expect(screen.getByLabelText("Leadership Present 1").textContent).toContain("Present");
  });
});

describe("map tooltip", () => {
  const marked = boardView(kurdish.ruleset, kurdish.data, setMarkers(turnOf("pkk"), "sirnak", "coercion", 1));
  const sirnak = marked.spaces.find((s) => s.id === "sirnak");
  if (sirnak === undefined) throw new Error("sirnak");
  /** The text of each tooltip line, in order. */
  const lines = (): (string | null)[] => [...screen.getByRole("tooltip").querySelectorAll("strong, dt, dd:not(.space-tip-list), li, p")].map((el) => el.textContent);
  const space = (name: string): HTMLElement => screen.getByRole("button", { name });

  it("shows one item of data on each line", () => {
    render(<Board view={marked} selected={[]} onSelect={vi.fn()} />);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.contextMenu(space("Şırnak"));
    const all = lines();
    expect(all.slice(0, 10)).toEqual(["Şırnak", "Pop", "1", "Terrain", "Mountain", "Level", "Passive Opposition", "Control", "None", "Pieces"]);
    const pieces = all.slice(10, 10 + sirnak.pieces.length);
    expect(pieces.length).toBeGreaterThan(0);
    for (const line of pieces) expect(line).toMatch(/^\d+ [^,·]+$/);
    expect(pieces.some((line) => line?.includes("Underground Guerrilla"))).toBe(true);
    expect(all.slice(10 + sirnak.pieces.length)).toEqual(["Markers", "1 Coercion", "Click: select", "Shift-click: add to selection", "Drag: move pieces to another space", "Press or Esc: close"]);
    expect(space("Şırnak").getAttribute("aria-describedby")).toBe(screen.getByRole("tooltip").id);
  });

  it("shows an empty space and an external box without empty lists", () => {
    const empty = { ...marked, spaces: marked.spaces.map((s) => s.id === "sirnak" ? { ...s, pieces: [], markers: [] } : s) };
    render(<Board view={empty} selected={[]} onSelect={vi.fn()} />);
    fireEvent.contextMenu(space("Şırnak"));
    expect(lines().slice(9)).toEqual(["Pieces", "None", "Click: select", "Shift-click: add to selection", "Drag: move pieces to another space", "Press or Esc: close"]);
    const box = marked.spaces.find((s) => s.kind !== "domestic" && document.querySelector(`[data-space="${s.id}"]`) !== null);
    if (box === undefined) throw new Error("external box");
    fireEvent.contextMenu(document.querySelector(`[data-space="${box.id}"]`) ?? document.body);
    expect(lines().slice(0, 3)).toEqual([box.name, "Type", "External box"]);
  });

  it("opens on a right-click and on keyboard focus, but not when the pointer crosses or clicks a space", () => {
    render(<Board view={marked} selected={[]} onSelect={vi.fn()} />);
    fireEvent.pointerOver(space("Şırnak"));
    fireEvent.pointerMove(space("Şırnak"));
    fireEvent.click(space("Şırnak"));
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(fireEvent.contextMenu(space("Hakkari"))).toBe(false);
    expect(lines()[0]).toBe("Hakkari");
    fireEvent.pointerOver(space("Şırnak"));
    fireEvent.pointerLeave(screen.getByRole("img", { name: "Board" }));
    expect(lines()[0]).toBe("Hakkari");
    fireEvent.contextMenu(space("Şırnak"));
    expect(lines()[0]).toBe("Şırnak");
    fireEvent.keyDown(space("Şırnak"), { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(space("Şırnak"));
    expect(lines()[0]).toBe("Şırnak");
    fireEvent.blur(space("Şırnak"));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("closes on a press at any place on the page and on a wheel zoom", () => {
    render(<><Board view={marked} selected={[]} onSelect={vi.fn()} onZoom={vi.fn()} /><button type="button">Outside</button></>);
    fireEvent.contextMenu(space("Şırnak"));
    expect(lines()[0]).toBe("Şırnak");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.contextMenu(space("Şırnak"));
    expect(lines()[0]).toBe("Şırnak");
    fireEvent.pointerDown(space("Hakkari"));
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.contextMenu(space("Şırnak"));
    expect(lines()[0]).toBe("Şırnak");
    fireEvent.wheel(screen.getByRole("img", { name: "Board" }), { deltaY: -100 });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens on a touch long press without a selection, and not on a tap or a touch drag", () => {
    vi.useFakeTimers();
    try {
      const onSelect = vi.fn();
      render(<Board view={marked} selected={[]} onSelect={onSelect} />);
      const touch = { pointerType: "touch", button: 0 };
      const hold = (ms: number): void => { act(() => { vi.advanceTimersByTime(ms); }); };
      fireEvent.pointerDown(space("Şırnak"), touch);
      hold(300);
      fireEvent.pointerUp(space("Şırnak"), touch);
      fireEvent.click(space("Şırnak"));
      hold(1000);
      expect(screen.queryByRole("tooltip")).toBeNull();
      expect(onSelect).toHaveBeenCalledTimes(1);
      fireEvent.pointerDown(space("Şırnak"), { ...touch, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(space("Şırnak"), { ...touch, clientX: 140, clientY: 100 });
      hold(1000);
      expect(screen.queryByRole("tooltip")).toBeNull();
      fireEvent.pointerUp(space("Şırnak"), touch);
      fireEvent.pointerDown(space("Hakkari"), { ...touch, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(space("Hakkari"), { ...touch, clientX: 104, clientY: 102 });
      hold(600);
      expect(lines()[0]).toBe("Hakkari");
      fireEvent.pointerUp(space("Hakkari"), touch);
      fireEvent.click(space("Hakkari"));
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(lines()[0]).toBe("Hakkari");
    } finally { vi.useRealTimers(); }
  });

  it("keeps the tooltip beside the focused space after the camera moves, and inside the viewport", () => {
    const size = (width: number, height: number): void => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(width);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
    };
    const at = (x: number, y: number): DOMRect => ({ left: x, top: y, width: 0, height: 0 }) as DOMRect;
    size(200, 300);
    const props = { view: marked, selected: [], onSelect: vi.fn() };
    const { rerender } = render(<Board {...props} />);
    const rect = vi.spyOn(space("Şırnak"), "getBoundingClientRect").mockReturnValue(at(-500, -500));
    fireEvent.focus(space("Şırnak"));
    rect.mockReturnValue(at(100, 100));
    rerender(<Board {...props} camera={{ zoom: 2, x: 40, y: 40 }} />);
    const tip = screen.getByRole("tooltip");
    expect([tip.style.left, tip.style.top]).toEqual(["116px", "116px"]);
    // Near the bottom right corner the tooltip goes to the other side of the point.
    rect.mockReturnValue(at(window.innerWidth - 50, window.innerHeight - 50));
    rerender(<Board {...props} camera={{ zoom: 2, x: 80, y: 80 }} />);
    expect([tip.style.left, tip.style.top]).toEqual([`${String(window.innerWidth - 266)}px`, `${String(window.innerHeight - 366)}px`]);
    // A tooltip taller than the room on each side stays inside the viewport.
    size(200, window.innerHeight - 40);
    rect.mockReturnValue(at(300, window.innerHeight / 2));
    rerender(<Board {...props} camera={{ zoom: 2, x: 90, y: 90 }} />);
    expect(tip.style.top).toBe("8px");
    vi.restoreAllMocks();
  });

  it("adds the target note when the rules engine lists candidates", () => {
    render(<Board view={marked} selected={[]} onSelect={vi.fn()} eligible={["sirnak"]} />);
    fireEvent.contextMenu(space("Şırnak"));
    expect(screen.getByRole("tooltip").textContent).toContain("You can choose this space.");
    fireEvent.contextMenu(space("Hakkari"));
    expect(screen.getByRole("tooltip").textContent).toContain("This space is not legal for this choice now. For an Operation or Special Activity, click the space to see the rule and the reason.");
  });
});

describe("Resources and politics card (UC-7)", () => {
  it("groups each faction name, resource count and label, including zero and updated totals", () => {
    const resourceView = (state: number, pkk: number) => ({ ...view, status: { ...view.status, tracks: view.status.tracks.map(t => ({ ...t, value: t.id === "resources.state" ? state : t.id === "resources.pkk" ? pkk : t.value })) } });
    const { rerender } = render(<TrackCard view={resourceView(3, 0)} />);
    for (const [name, count] of [["State", "3"], ["PKK", "0"]] as const) {
      const summary = screen.getByRole("group", { name: `${name} Resources` }).querySelector("summary");
      expect([...(summary?.children ?? [])].map(el => el.textContent)).toEqual([name, count, "Resources"]);
    }
    rerender(<TrackCard view={resourceView(0, 50)} />);
    expect(screen.getByLabelText("State Resources").querySelector("summary b")?.textContent).toBe("0");
    expect(screen.getByLabelText("PKK Resources").querySelector("summary b")?.textContent).toBe("50");
    expect(screen.getByLabelText("Legitimacy").querySelector("summary")?.textContent).toBe("Legitimacy10");
  });

  it("marks numeric values as figures and leaves word values as words (47 s7)", () => {
    render(<TrackCard view={view} />);
    expect(screen.getByLabelText("Legitimacy").querySelector("summary b")?.className).toBe("track-figure");
    expect(screen.getByLabelText("State Resources").querySelector("summary b")?.className).toBe("track-figure");
    const er = screen.getByRole("group", { name: "Emergency Rule" }).querySelector(".track-summary b");
    expect(er?.textContent).toBe("Martial Law");
    expect(er?.className).toBe("");
  });

  it("lists the tracks that have no place on the map, none of the ones drawn on a map box", () => {
    render(<TrackCard view={view} />);
    const card = screen.getByLabelText("Resources and politics");
    for (const name of ["State Resources", "PKK Resources", "Legitimacy", "Emergency Rule", "Ceasefire", "Legal Space"]) expect(card.querySelector(`[aria-label="${name}"]`)).not.toBeNull();
    for (const name of ["Syria posture", "KDP posture", "PUK posture", "Europe"]) expect(card.querySelector(`[aria-label="${name}"]`)).toBeNull();
  });

  it("draws Resources as a bar with the value, Legitimacy as numbered boxes, step tracks as steps", () => {
    render(<TrackCard view={view} />);
    expect(screen.getByLabelText("State Resources").textContent).toContain("12");
    expect(screen.getByLabelText("State Resources").querySelector(".track-bar")).not.toBeNull();
    const legit = screen.getByLabelText("Legitimacy");
    expect(legit.querySelectorAll(".mini-box")).toHaveLength(21);
    expect(legit.querySelector("[aria-current]")?.textContent).toBe("10");
    const er = screen.getByLabelText("Emergency Rule states");
    expect([...er.querySelectorAll(".mini-step")].map((e) => e.textContent)).toEqual(["Martial Law", "OHAL", "OHAL Extended Powers", "Normalizing"]);
    expect(er.querySelector("[aria-current]")?.textContent).toBe("Martial Law");
  });

  it("keeps the step scales in a closed disclosure so the card stays one summary row", () => {
    render(<TrackCard view={view} />);
    const scales = screen.getByLabelText("Emergency Rule states").closest("details");
    expect(scales).not.toBeNull();
    expect(scales?.open).toBe(false);
    expect(scales?.querySelector("summary")?.textContent).toBe("Scales");
    expect(scales?.closest(".track-summaries")).not.toBeNull();
  });

  it("falls back to words for a value with no readable name", () => {
    const odd = { ...view, status: { ...view.status, tracks: [{ id: "mood", display: "Mood", value: "veryTense", steps: ["calm", "veryTense"] }] } };
    render(<TrackCard view={odd} />);
    expect(screen.getByLabelText("Mood states").querySelector("[aria-current]")?.textContent).toBe("Very Tense");
  });

  const scoreView = (scores: Record<string, number>, thresholds: Record<string, number>, phase = view.status.phase) => ({ ...view, status: { ...view.status, phase, scores, thresholds } });
  const summary = (): string => document.querySelector(".victory-summary")?.textContent ?? "";

  it.each(["card", "propaganda"])("AC4.1: shows State X/Y and PKK X/Y in the closed Victory track summary (%s phase)", (phase) => {
    render(<StatusBar view={scoreView({ state: 12, pkk: 8 }, { state: 49, pkk: 32 }, phase)} />);
    expect(summary()).toBe("Victory track State 12/49 | PKK 8/32");
    expect(screen.getByText("State 12/49")).toBeTruthy();
  });

  it("AC4.2: a missing threshold shows X/–, and a score above its threshold still shows", () => {
    render(<StatusBar view={scoreView({ state: 60, pkk: 8 }, { state: 49 })} />);
    expect(summary()).toBe("Victory track State 60/49 | PKK 8/–");
  });

  it("the status bar no longer repeats the tracks", () => {
    render(<StatusBar view={view} />);
    expect(screen.queryByLabelText("Tracks")).toBeNull();
    expect(screen.queryByLabelText("Legitimacy")).toBeNull();
  });
});

describe("map boxes and terrain (UC-7)", () => {
  it("shows host postures on their boxes and Europe as a vertical track", () => {
    render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    const kdp = screen.getByLabelText("KDP posture track");
    expect(kdp.querySelector("[aria-current]")?.textContent).toBe("KDP: Host");
    expect(screen.getByLabelText("Syria posture track")).toBeTruthy();
    expect(screen.getByLabelText("PUK posture track")).toBeTruthy();
    // Doc 56 IR-50: Iran shows its posture like the other host boxes.
    expect(screen.getByLabelText("Iran posture track").querySelector("[aria-current]")?.textContent).toBe("Iran: Restricted");
    const europe = screen.getByLabelText("Europe track");
    expect([...europe.querySelectorAll("[data-track-value]")].map(el => el.textContent)).toEqual(["5", "4", "3", "2", "1", "0"]);
    expect(europe.getAttribute("aria-valuenow")).toBe(String(view.status.tracks.find(t => t.id === "europe")?.value));
    expect(europe.querySelector("rect")).toBeNull();
  });

  it("shades every Mountain space, draws the sourced lake without rivers and no links between spaces", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    const mountains = view.spaces.filter((s) => s.terrain === "mountain" && !isInset(s)).map((s) => s.id);
    const drawn = new Set([...container.querySelectorAll("[data-terrain='mountain']")].map((e) => e.getAttribute("data-of")));
    expect([...drawn].sort()).toEqual([...mountains].sort());
    expect(container.querySelector(".map-relief.mountain")?.getAttribute("clip-path")).toBe("url(#clip-mountains)");
    expect(container.querySelectorAll(".map-river")).toHaveLength(0);
    expect(container.querySelectorAll(".map-lake")).toHaveLength(1);
    expect(container.querySelectorAll(".europe-track line")).toHaveLength(1);
    expect(container.querySelectorAll("line:not(.map-arrow line):not(.europe-track line)")).toHaveLength(0);
  });
});

describe("map drag (UC-5)", () => {
  it("a drag from one space to another reports the move; a press and release on one space does not", () => {
    const onDrag = vi.fn();
    render(<Board view={view} selected={[]} onSelect={vi.fn()} onDrag={onDrag} />);
    const hakkari = screen.getByRole("button", { name: "Hakkari" });
    const sirnak = screen.getByRole("button", { name: "Şırnak" });
    fireEvent.pointerDown(hakkari, { button: 0 });
    fireEvent.pointerUp(hakkari, { button: 0 });
    expect(onDrag).not.toHaveBeenCalled();
    fireEvent.pointerDown(hakkari, { button: 0 });
    fireEvent.pointerUp(sirnak, { button: 0 });
    expect(onDrag).toHaveBeenCalledWith("hakkari", "sirnak");
  });

  it("draws an arrow with the piece count for each planned move", () => {
    render(<Board view={view} selected={[]} onSelect={vi.fn()} arrows={[{ from: "hakkari", to: "sirnak", count: 3 }]} />);
    const moves = screen.getByLabelText("Planned moves");
    expect(moves.querySelectorAll("line")).toHaveLength(1);
    expect(moves.textContent).toBe("3");
  });
});

describe("approved atlas board", () => {
  it("separates real geography from selectable areas and removes river lines", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    expect(container.querySelector("[data-geography='country-borders']")).not.toBeNull();
    expect(container.querySelector("[data-geography='lake-van']")?.getAttribute("d")?.length).toBeGreaterThan(1000);
    expect(container.querySelectorAll(".map-river")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Diyarbakır City (Amed)" }).querySelector("image")?.getAttribute("href")).toBe("/diyarbakir-city.webp");
    expect(screen.getByRole("button", { name: "Diyarbakır hinterland" })).toBeTruthy();
  });

  it("shows a printed population and separate live Control and Support counters, including empty slots", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    const city = container.querySelector("[data-info='diyarbakir-city']");
    expect(city?.querySelector("[aria-label='Population 2']")?.textContent).toBe("2");
    expect(city?.querySelector("[aria-label='State Control']")).not.toBeNull();
    const sirnak = container.querySelector("[data-info='sirnak']");
    expect(sirnak?.querySelector("[aria-label='No Control']")).not.toBeNull();
    expect(sirnak?.querySelector("[aria-label='Passive Opposition']")?.textContent).toContain("×1");
    const rural = container.querySelector("[data-info='diyarbakir-rural']");
    expect(rural?.querySelector("[aria-label='Neutral']")).not.toBeNull();
  });

  it("takes every counter, chip and piece color from a token or the package faction color (47 s4)", () => {
    const marked = boardView(kurdish.ruleset, kurdish.data, setMarkers(setMarkers(turnOf("pkk"), "sirnak", "coercion", 2), "hakkari", "office", 1));
    const levels = { ...marked, spaces: marked.spaces.map(s => s.id === "sirnak" ? { ...s, level: 2, levelName: "activeSupport", control: "pkk" } : s.id === "hakkari" ? { ...s, level: -1, levelName: "passiveOpposition" } : s) };
    const { container } = render(<Board view={levels} selected={[]} onSelect={vi.fn()} />);
    const factionColors = new Set(levels.factions.map(f => f.color));
    const paints = [...container.querySelectorAll("[data-info] [fill], [data-info] [stroke]")].flatMap(el => [el.getAttribute("fill"), el.getAttribute("stroke")]).filter((v): v is string => v !== null);
    expect(paints.length).toBeGreaterThan(50);
    expect(paints.filter(v => !v.startsWith("var(--") && v !== "none" && !factionColors.has(v))).toEqual([]);
    const sirnak = container.querySelector("[data-info='sirnak'] [aria-label='Active Support'] .counter-face");
    expect(sirnak?.getAttribute("fill")).toBe("var(--state)");
    const hakkari = container.querySelector("[data-info='hakkari'] [aria-label='Passive Opposition'] .counter-face");
    expect(hakkari?.getAttribute("fill")).toBe("var(--pkk-tint)");
  });

  it("upper-cases Turkish names by Turkish rules and English words by English rules (DEC-91)", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    const shown = [...container.querySelectorAll(".atlas-label")].map(t => t.textContent.toLocaleUpperCase(t.getAttribute("lang") ?? "und"));
    for (const name of ["SİİRT", "BİTLİS", "HAKKARİ", "MARDİN", "DİYARBAKIR", "AĞRI-IĞDIR", "ŞIRNAK", "ŞANLIURFA", "ELAZIĞ", "TUNCELİ", "HINTERLAND", "IRAN", "WESTERN", "CITIES", "SYRIA-BEKAA"]) expect(shown).toContain(name);
    expect(shown).not.toContain("İRAN");
    expect(shown).not.toContain("HİNTERLAND");
  });

  it("spaces two-line names wider than the 22 px label line box (about 25.3 units)", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    for (const id of ["diyarbakir-rural", "western-cities"]) {
      const [first, second] = [...container.querySelectorAll(`[data-info='${id}'] .atlas-label`)].map(t => Number(t.getAttribute("y")));
      expect((second ?? 0) - (first ?? 0)).toBeGreaterThanOrEqual(28);
    }
  });

  it("renders the same atlas for a saved view while keeping all legal links unchanged", () => {
    const before = JSON.stringify(view);
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    expect(container.querySelectorAll("[data-info]")).toHaveLength(22);
    expect(JSON.stringify(view)).toBe(before);
    expect(view.links.some(l => [l.a, l.b].includes("mardin") && [l.a, l.b].includes("kdp-zone"))).toBe(false);
  });
});

it.each([
  ["activeSupport", 2, "Active Support", "×2"],
  ["passiveSupport", 1, "Passive Support", "×1"],
  ["activeOpposition", -2, "Active Opposition", "×2"],
] as const)("updates live counters for %s and PKK Control", (levelName, level, label, multiplier) => {
  const changed = { ...view, spaces: view.spaces.map(s => s.id === "sirnak" ? { ...s, level, levelName, control: "pkk" } : s) };
  const { container } = render(<Board view={changed} selected={[]} onSelect={vi.fn()} />);
  const info = container.querySelector("[data-info='sirnak']");
  expect(info?.querySelector("[aria-label='PKK Control']")?.textContent).toBe("PKK");
  expect(info?.querySelector(`[aria-label='${label}']`)?.textContent).toContain(multiplier);
});

it("keeps the city and hinterland independently keyboard-selectable", () => {
  const select = vi.fn();
  render(<Board view={view} selected={[]} onSelect={select} />);
  fireEvent.keyDown(screen.getByRole("button", {name: "Diyarbakır City (Amed)"}), {key: "Enter"});
  fireEvent.keyDown(screen.getByRole("button", {name: "Diyarbakır hinterland"}), {key: "Enter",shiftKey: true});
  expect(select.mock.calls).toEqual([["diyarbakir-city",false],["diyarbakir-rural",true]]);
});

describe("approved readable layout", () => {
  it("keeps Western Cities in a space box and Europe in a separate track", () => {
    const {container} = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    expect([...container.querySelectorAll("[data-callout]")].map(e=>e.getAttribute("data-info")).sort()).toEqual(["western-cities"]);
    expect(container.querySelector("[data-geography='outside-play']")?.textContent).toContain("OUT OF PLAY");
    expect(screen.getAllByRole("button")).toHaveLength(22);
  });

  it("highlights the exact rules neighbors without implying a city connection", () => {
    const {container} = render(<Board view={view} selected={["elazig"]} onSelect={vi.fn()} />);
    expect([...container.querySelectorAll(".map-space.neighbor")].map(e=>e.getAttribute("data-space")).sort()).toEqual(["bingol-tunceli","diyarbakir-rural"]);
    expect(container.querySelector(".map-space[data-space='diyarbakir-rural'] .atlas-outline")?.getAttribute("d")).not.toContain("A94");
    const city = container.querySelector("[data-space='diyarbakir-city'] image");
    expect(city?.getAttribute("opacity")).toBe("0.4");
  });

  it("keeps political states in the Scales disclosure and numeric scales available on expansion", () => {
    render(<TrackCard view={view} />);
    const card = screen.getByLabelText("Resources and politics");
    expect(card.querySelectorAll("details")).toHaveLength(4);
    expect(screen.getByLabelText("Emergency Rule").textContent).toContain("Martial Law");
    for (const [name, steps] of [["Emergency Rule", 4], ["Ceasefire", 3], ["Legal Space", 4]] as const) {
      const states = screen.getByRole("group", { name: `${name} states` });
      expect(states.closest("details")?.className).toBe("track-scales");
      expect(states.querySelectorAll(".mini-step")).toHaveLength(steps);
      expect(states.querySelectorAll("[aria-current='true']")).toHaveLength(1);
    }
    expect(card.querySelector("[aria-label='State Resources'] summary")?.textContent).toContain("12");
    expect(card.querySelector("[aria-label='Legitimacy'] .mini-track")?.children).toHaveLength(21);
  });

  it("shows the Successor track only while a Successor value is on it (DEC-65)", () => {
    const banned = boardView(kurdish.ruleset, kurdish.data, { ...turnOf("pkk"), tracks: { ...turnOf("pkk").tracks, successor: 2 } });
    render(<TrackCard view={banned} />);
    expect(screen.getByLabelText("Successor Offices").querySelector("summary")?.textContent).toContain("2");
  });
});

describe("hidden marker toggle (P4-07)", () => {
  it("removes hidden markers from every space and keeps the others", () => {
    const marked = boardView(kurdish.ruleset, kurdish.data, setMarkers(setMarkers(setMarkers(turnOf("pkk"), "sirnak", "covert", 2), "sirnak", "coercion", 1), "hakkari", "covert", 1));
    const shown = withoutHidden(marked);
    expect(shown.spaces.flatMap(s => s.markers.filter(m => m.hidden))).toEqual([]);
    expect(shown.spaces.find(s => s.id === "sirnak")?.markers.map(m => m.marker)).toEqual(["coercion"]);
    expect(shown.spaces.map(s => s.pieces)).toEqual(marked.spaces.map(s => s.pieces));
    expect(marked.spaces.find(s => s.id === "hakkari")?.markers.map(m => m.marker)).toEqual(["covert"]);
  });
});

it.each([0, 3, 5])("shows Europe value %s without a playable hit area", value => {
  const select = vi.fn();
  const updated = { ...view, status: { ...view.status, tracks: view.status.tracks.map(t => t.id === "europe" ? { ...t, value } : t) } };
  const { container } = render(<Board view={updated} selected={[]} onSelect={select} />);
  const europe = screen.getByRole("meter", { name: "Europe track" });
  expect(europe.getAttribute("aria-valuemin")).toBe("0");
  expect(europe.getAttribute("aria-valuemax")).toBe("5");
  expect(europe.getAttribute("aria-valuenow")).toBe(String(value));
  expect(europe.querySelectorAll("[aria-current]")).toHaveLength(1);
  expect(europe.querySelector("[aria-current]")?.getAttribute("data-track-value")).toBe(String(value));
  expect(container.querySelector('[data-space="europe"]')).toBeNull();
  fireEvent.click(europe);
  fireEvent.keyDown(europe, { key: "Enter" });
  expect(select).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Western Cities" }));
  expect(select).toHaveBeenCalledWith("western-cities", false);
});

describe("city art and small spaces (DD-22)", () => {
  it("draws each City with its own illustration", () => {
    render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    for (const [name, href] of [["Diyarbakır City (Amed)", "/diyarbakir-city.webp"], ["Van City", "/van-city.webp"], ["Batman City", "/batman-city.webp"]] as const)
      expect(screen.getByRole("button", { name }).querySelector("image")?.getAttribute("href"), name).toBe(href);
  });

  it("draws a block at reduced scale only where the area is small", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    expect(container.querySelector("[data-info='batman-city']")?.getAttribute("transform")).toMatch(/^translate\(.*\) scale\(0\.\d+\) translate\(.*\)$/);
    expect(container.querySelector("[data-info='sanliurfa']")?.getAttribute("transform")).toBeNull();
  });

  it("draws a hinterland outline without the hole of its city", () => {
    const { container } = render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
    for (const id of ["diyarbakir-rural", "van-rural", "batman-rural"])
      expect(container.querySelector(`.map-space[data-space='${id}'] .atlas-outline`)?.getAttribute("d")?.match(/Z/g)?.length, id).toBe(1);
  });
});
