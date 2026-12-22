// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardView } from "../../server/view.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { turnOf } from "../../../test/board.ts";
import { MAP_MODES, MapCanvas } from "./MapCanvas.tsx";
import { Board, SpaceDetail } from "./Board.tsx";
import { ATLAS } from "./atlas-data.ts";
const view = boardView(kurdish.ruleset,kurdish.data,turnOf("pkk"));
const navigation = { navigationVisible: true, navigationPosition: null, onNavigationMove: vi.fn() };
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("map navigation and layers", () => {
  it("zooms, pans with arrow keys and restores the exact fit camera", () => {
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button",{name:"Fit map"}));
    const board=screen.getByRole("img",{name:"Board"});
    const initial=board.getAttribute("viewBox");
    fireEvent.click(screen.getByRole("button",{name:"Zoom in"}));
    expect(board.getAttribute("viewBox")).not.toBe(initial);
    expect(screen.getByLabelText("Map zoom").textContent).toBe("125%");
    const zoomed=board.getAttribute("viewBox");
    fireEvent.keyDown(board,{key:"ArrowRight"});
    expect(board.getAttribute("viewBox")).not.toBe(zoomed);
    fireEvent.click(screen.getByRole("button",{name:"Fit map"}));
    expect(board.getAttribute("viewBox")).toBe(initial);
  });
  it("preserves selection access in every display mode and sends only supplied candidate IDs", () => {
    const select=vi.fn();
    const {rerender}=render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={select} eligible={["sirnak"]} />);
    for (const mode of MAP_MODES) {
      rerender(<MapCanvas {...navigation} mode={mode} view={view} selected={[]} onSelect={select} eligible={["sirnak"]} />);
      expect(screen.getByRole("img",{name:"Board"}).classList.contains(`mode-${mode}`)).toBe(true);
      expect(screen.getByRole("meter", {name:"Europe track"})).toBeTruthy();
      fireEvent.keyDown(screen.getByRole("button",{name:"Hakkari"}),{key:" "});
    }
    expect(select).toHaveBeenCalledTimes(4);
    expect(screen.getByRole("button",{name:"Şırnak"}).classList.contains("eligible")).toBe(true);
    expect(screen.getByRole("button",{name:"Hakkari"}).classList.contains("ineligible")).toBe(true);
  });
  it("finds a space by name and keeps the city independently selectable", () => {
    const select=vi.fn();
    const {container}=render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={select} />);
    fireEvent.change(screen.getByLabelText("Find space"),{target:{value:"diyarbakir-city"}});
    expect(select).toHaveBeenCalledWith("diyarbakir-city",false);
    const rail=container.querySelector('.map-space[data-space="diyarbakir-city"]');
    if(rail === null) throw new Error("city space");
    fireEvent.click(rail,{shiftKey:true});
    expect(select).toHaveBeenLastCalledWith("diyarbakir-city",true);
  });
  it("retains complete dense contents in inspection while showing explicit overflow without scaling", () => {
    const original=view.spaces.find(s=>s.id === "sirnak");
    if(original === undefined) throw new Error("sirnak");
    const dense={...original,markers:Array.from({length:9},(_,i)=>({marker:`test${String(i)}`,count:i+1,hidden:false,side:"old"}))};
    const {container}=render(<><Board view={{...view,spaces:view.spaces.map(s=>s.id === dense.id ? dense : s)}} selected={[]} onSelect={vi.fn()} /><SpaceDetail space={dense} /></>);
    expect(container.querySelector('[data-info="sirnak"] .atlas-overflow')).not.toBeNull();
    expect(container.querySelector('[data-info="sirnak"] [transform*="scale"]')).toBeNull();
    for(const m of dense.markers) expect(screen.getByLabelText("Şırnak detail").textContent).toContain(`Test ${m.marker.slice(4)} (Old)`);
  });
});

it("distinguishes troops and police with letters as well as shade", () => {
  render(<Board view={view} selected={[]} onSelect={vi.fn()} />);
  expect(screen.getAllByLabelText("2 Troops")[0]?.textContent).toContain("T");
  expect(screen.getAllByLabelText("1 Police")[0]?.textContent).toContain("P");
});

it("canceled Alt-pan does not discard the next valid space selection", () => {
  const select=vi.fn();
  render(<Board view={view} selected={[]} onSelect={select} onPan={vi.fn()} />);
  const board=screen.getByRole("img",{name:"Board"});
  const capture=vi.fn();
  Object.defineProperty(board,"setPointerCapture",{value:capture});
  fireEvent.pointerDown(board,{button:0,altKey:true,pointerId:1});
  expect(capture).toHaveBeenCalled();
  fireEvent.pointerCancel(board,{pointerId:1});
  fireEvent.click(screen.getByRole("button",{name:"Hakkari"}));
  expect(select).toHaveBeenCalledWith("hakkari",false);
});

it("keeps the Western Cities hit area and selection outline outside the country clip", () => {
  render(<Board view={view} selected={["western-cities"]} onSelect={vi.fn()} />);
  const area=screen.getByRole("button",{name:"Western Cities"});
  expect(area.querySelector(".atlas-area")?.getAttribute("clip-path")).toBeNull();
  expect(area.querySelector('[stroke-width="4"]')?.getAttribute("clip-path")).toBeNull();
});

it("finds the Europe track without adding it to an operation plan", () => {
  const select = vi.fn();
  render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={select} />);
  expect(screen.getByRole("option", { name: "Europe track" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Find space"), { target: { value: "europe" } });
  expect(select).not.toHaveBeenCalled();
  fireEvent.focus(screen.getByRole("meter", { name: "Europe track" }));
  expect(select).not.toHaveBeenCalled();
});

describe("wheel zoom and drag pan", () => {
  const readout = (): string | null => screen.getByLabelText("Map zoom").textContent;
  const withCapture = (board: Element): void => {
    Object.defineProperty(board, "setPointerCapture", { value: vi.fn(), configurable: true });
    Object.defineProperty(board, "releasePointerCapture", { value: vi.fn(), configurable: true });
  };
  it("zooms in steps with the wheel and stops the page from scrolling", () => {
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit map" }));
    const board = screen.getByRole("img", { name: "Board" });
    expect(fireEvent.wheel(board, { deltaY: -100 })).toBe(false);
    expect(readout()).toBe("125%");
    expect(fireEvent.wheel(board, { deltaY: 100 })).toBe(false);
    expect(readout()).toBe("100%");
  });
  it("clamps wheel zoom between 100% and 400%", () => {
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit map" }));
    const board = screen.getByRole("img", { name: "Board" });
    fireEvent.wheel(board, { deltaY: 100 });
    expect(readout()).toBe("100%");
    for (let i = 0; i < 20; i++) fireEvent.wheel(board, { deltaY: -100 });
    expect(readout()).toBe("400%");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Zoom in" }).disabled).toBe(true);
  });
  it("pans with a primary-button drag on the background without selecting a space", () => {
    const select = vi.fn();
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={select} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit map" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const board = screen.getByRole("img", { name: "Board" });
    withCapture(board);
    const before = board.getAttribute("viewBox");
    fireEvent.pointerDown(board, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board, { pointerId: 1, clientX: 140, clientY: 120 });
    fireEvent.pointerUp(board, { button: 0, pointerId: 1, clientX: 140, clientY: 120 });
    fireEvent.click(board);
    expect(board.getAttribute("viewBox")).not.toBe(before);
    expect(select).not.toHaveBeenCalled();
  });
  it("pans with a middle-button drag that starts on a space", () => {
    const onDrag = vi.fn();
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={vi.fn()} onDrag={onDrag} />);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const board = screen.getByRole("img", { name: "Board" });
    withCapture(board);
    const before = board.getAttribute("viewBox");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Hakkari" }), { button: 1, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board, { pointerId: 1, clientX: 60, clientY: 100 });
    fireEvent.pointerUp(screen.getByRole("button", { name: "Şırnak" }), { button: 1, pointerId: 1 });
    expect(board.getAttribute("viewBox")).not.toBe(before);
    expect(onDrag).not.toHaveBeenCalled();
  });
  it("keeps drag-to-plan for a primary-button drag that starts on a space", () => {
    const onDrag = vi.fn();
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={vi.fn()} onDrag={onDrag} />);
    const board = screen.getByRole("img", { name: "Board" });
    withCapture(board);
    const before = board.getAttribute("viewBox");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Hakkari" }), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board, { pointerId: 1, clientX: 160, clientY: 100 });
    fireEvent.pointerUp(screen.getByRole("button", { name: "Şırnak" }), { button: 0, pointerId: 1 });
    expect(onDrag).toHaveBeenCalledWith("hakkari", "sirnak");
    expect(board.getAttribute("viewBox")).toBe(before);
  });
  it("keeps the map inside the view when panning at a low zoom", () => {
    render(<MapCanvas {...navigation} view={view} selected={[]} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit map" }));
    const board = screen.getByRole("img", { name: "Board" });
    const fit = board.getAttribute("viewBox");
    for (let i = 0; i < 40; i++) fireEvent.keyDown(board, { key: "ArrowRight" });
    expect(board.getAttribute("viewBox")).toBe(fit);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    act(() => {
      for (let i = 0; i < 80; i++) fireEvent.keyDown(board, { key: "ArrowRight" });
    });
    const [x = 0, , w = 0] = (board.getAttribute("viewBox") ?? "").split(" ").map(Number);
    expect(x + w).toBeLessThanOrEqual(ATLAS.width + .001);
  });
});

describe("moving Map navigation", () => {
  function renderNavigation() {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 230, 40));
    const move = vi.fn(), plan = vi.fn();
    const props = { view, selected: ["sirnak"], onSelect: vi.fn(), onDrag: plan, onNavigationMove: move, navigationPosition: null };
    const rendered = render(<MapCanvas navigationVisible {...props} />);
    const handle = screen.getByRole("button", { name: "Move Map navigation" });
    Object.defineProperty(handle, "setPointerCapture", { value: vi.fn() });
    const toolbar = screen.getByRole("group", { name: "Map navigation" });
    const board = screen.getByRole("img", { name: "Board" });
    return { ...rendered, props, move, plan, board, handle, toolbar };
  }

  it.each(["cancel", "capture loss"])("restores placement after %s without committing a move", failure => {
    const { handle, toolbar, board, move, plan } = renderNavigation();
    const camera = board.getAttribute("viewBox");
    const initial = toolbar.style.cssText;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 35, clientY: 565 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 95, clientY: 475 });
    expect(toolbar.style.cssText).not.toBe(initial);
    const cancel = failure === "cancel" ? fireEvent.pointerCancel : fireEvent.lostPointerCapture;
    cancel(handle, { pointerId: 1 });
    expect(toolbar.style.cssText).toBe(initial);
    expect(move).not.toHaveBeenCalled();
    expect(plan).not.toHaveBeenCalled();
    expect(board.getAttribute("viewBox")).toBe(camera);
  });

  it("commits a bounded placement once, even when pointer capture then ends", () => {
    const { handle, move, plan } = renderNavigation();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 35, clientY: 565 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 888, clientY: 210 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 888, clientY: 210 });
    fireEvent.lostPointerCapture(handle, { pointerId: 1 });
    expect(move).toHaveBeenCalledExactlyOnceWith({ x: 570, y: 195 });
    expect(plan).not.toHaveBeenCalled();
  });

  it("discards a keyboard preview on hide and retains the controlled placement", () => {
    const { handle, toolbar, move, props, rerender } = renderNavigation();
    const initial = toolbar.style.cssText;
    fireEvent.keyDown(handle, { key: "Enter" });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(toolbar.style.cssText).not.toBe(initial);
    rerender(<MapCanvas navigationVisible={false} {...props} />);
    rerender(<MapCanvas navigationVisible {...props} />);
    expect(screen.getByRole("group", { name: "Map navigation" }).style.cssText).toBe(initial);
    expect(move).not.toHaveBeenCalled();
  });
});
