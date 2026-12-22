// The screen half of the plain-language safeguard (`test/plain-language.test.ts` has the texts): it opens the
// real screens on the real server and fails when a design reference, a card number or a raw name shows
// in a text, a tooltip, a label or a choice.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

// The server modules find their files with URL, which the browser environment replaces. So this file runs in the
// Node environment and adds the browser globals itself.
await vi.hoisted(async () => {
  const { builtinEnvironments } = await import("vitest/runtime");
  const node = globalThis.URL;
  await builtinEnvironments.jsdom.setup(globalThis, {});
  globalThis.URL = node;
});

import { join } from "node:path";
import { coinHandlers } from "../engine/coin/handlers.ts";
import { createEngine } from "../engine/index.ts";
import { decisionPoint } from "../cli/candidates.ts";
import { seatBots } from "../main.ts";
import { buildApp } from "../server/app.ts";
import { SessionService } from "../server/service.ts";
import { openStore } from "../store/migrate.ts";
import { kurdish, kurdishDir } from "../../test/kurdish-package.ts";
import { plainFaults } from "../../test/refusals.ts";
import { api } from "./api.ts";
import { App } from "./App.tsx";
import { Play } from "./play/Play.tsx";

const service = new SessionService(openStore(":memory:"), join(kurdishDir, "..", ".."), seatBots);
const app = buildApp(service);
const engine = createEngine(coinHandlers);
const SEATS = { state: "S-RANDOM@1", pkk: "P-RANDOM@1" };

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
    const r = await app.inject({ method: (init?.method ?? "GET") as "GET", url, ...(init?.body === undefined ? {} : { payload: init.body, headers: { "content-type": "application/json" } }) });
    return new Response(r.statusCode === 204 ? null : r.body, { status: r.statusCode, headers: { "content-type": r.headers["content-type"]?.toString() ?? "application/json" } });
  });
  // The board measures itself; jsdom has no layout.
  vi.stubGlobal("ResizeObserver", class { observe(): void { /* no layout */ } unobserve(): void { /* no layout */ } disconnect(): void { /* no layout */ } });
  Element.prototype.scrollIntoView = () => undefined;
});
afterAll(async () => { vi.unstubAllGlobals(); await app.close(); });
afterEach(cleanup);

/** Every text on the page that a player can read: the text itself, tooltips, labels and placeholders. */
function readable(): string[] {
  const texts: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
    if (node instanceof Element) for (const name of ["title", "aria-label", "placeholder", "alt"]) texts.push(node.getAttribute(name) ?? "");
    else if (node.parentElement?.closest("style, script") === null) texts.push(node.textContent ?? "");
  }
  return texts.map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t !== "");
}
const seen = new Map<string, string>();
const collect = (where: string): void => { for (const text of readable()) if (!seen.has(text)) seen.set(text, where); };
const faults = (): string[] => [...seen].flatMap(([text, where]) => plainFaults(text).map((f) => `${where}: ${f}`));
const settle = (): Promise<void> => new Promise((r) => { setTimeout(r, 15); });
const press = async (name: string | RegExp): Promise<boolean> => {
  const button = screen.queryAllByRole<HTMLButtonElement>("button", { name }).find((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true");
  if (button === undefined) return false;
  fireEvent.click(button);
  await settle();
  return true;
};

/** Play a game without seats, so the Play screen waits for a player at each stop. */
function* playOn(sessionId: string): Generator<string> {
  for (let i = 0; i < 3000; i++) {
    const { ruleset, head } = service.session(sessionId);
    if (head.state.ended !== null) { yield "ended"; return; }
    const point = decisionPoint(engine, ruleset, head.state);
    yield `${head.view.status.phase} ${head.state.pending === null ? "" : "question "}${point.kind}`;
    // The open Play screen makes a move of its own at the setup.
    if (service.session(sessionId).head.stateHash !== head.stateHash) continue;
    if (point.kind === "auto") { service.submit(sessionId, point.command, head.actionId, head.stateHash); continue; }
    let step = seatBots.step(engine, ruleset, head.state, SEATS, null);
    if (step.command === null) step = seatBots.step(engine, ruleset, head.state, SEATS, step.partial);
    if (step.command === null) throw new Error(`no command at ${point.kind}`);
    service.submit(sessionId, step.command, head.actionId, head.stateHash);
  }
}

it("the Play screen of a whole game shows no code and no raw name", async () => {
  const { sessionId } = service.createSession({ dir: kurdishDir, scenarioId: "full-campaign", seed: 205, name: "Test game" });
  const stops = new Map<string, number>();
  let cards = 0;
  for (const stop of playOn(sessionId)) {
    const times = stops.get(stop) ?? 0;
    stops.set(stop, times + 1);
    // The first stops of each kind, then a card now and then.
    if (times >= 2 && !(stop.startsWith("card") && times % 12 === 0)) continue;
    render(<Play api={api} sessionId={sessionId} />);
    await screen.findByLabelText("Status");
    await settle();
    collect(`Play, ${stop}`);
    if (stop.startsWith("card") && cards++ < 12) {
      if (await press(/^Execute unshaded/)) collect("Event question");
      if (await press(/^Execute shaded/)) collect("Event question");
      for (const box of ["Limited Op", "Op + SA"]) {
        if (!(await press(box))) continue;
        for (const group of ["[aria-label='Operations'] button", "[aria-label='Special Activity'] button"]) {
          for (const b of document.querySelectorAll(group)) { fireEvent.click(b); await settle(); collect(`Plan, ${b.textContent}`); }
        }
      }
    }
    if (times === 0) {
      for (const item of ["Tracks", "Forces table", "Key", "Hide Covert"]) {
        fireEvent.click(screen.getByRole("menuitem", { name: item === "Hide Covert" ? "Map" : "View" }));
        const choice = screen.queryAllByRole("menuitemcheckbox", { name: item })[0];
        if (choice === undefined) throw new Error(`no menu item ${item}`);
        fireEvent.click(choice);
        await settle();
        collect(`View, ${item}`);
      }
      // Each kind of space once: its tooltip and its details.
      for (const space of ["sirnak", "western-cities", "kdp-zone"]) {
        const at = document.querySelector(`[data-space="${space}"]`);
        if (at === null) throw new Error(`no space ${space}`);
        fireEvent.focus(at);
        fireEvent.contextMenu(at);
        await settle();
        collect(`Space ${space}`);
      }
      fireEvent.keyDown(document.body, { key: "h" });
      await settle();
      collect("History");
      fireEvent.keyDown(document.body, { key: "?" });
      await settle();
      collect("Help");
    }
    cleanup();
  }
  expect(stops.has("ended")).toBe(true);
  expect(seen.size).toBeGreaterThan(500);
  expect(faults()).toEqual([]);
}, 120_000);

it("the other screens show no code and no raw name", async () => {
  seen.clear();
  const { sessionId } = service.createSession({ dir: kurdishDir, scenarioId: "full-campaign", seed: 7, name: "Test game two", seats: { state: "S-CON@4" } });
  const { head } = service.session(sessionId);
  service.annotate(sessionId, { anchor: "state", actionId: null, text: "Too hard here", categoryIds: ["rule-ambiguity"], focus: { panel: "board", selectedSpace: "kdp-zone", selectedPieces: [], hoveredActionId: null } });
  expect(head.state.ended).toBeNull();
  render(<App api={api} />);
  await screen.findByRole("button", { name: "Start a new game" });
  await settle();
  collect("Home");
  await press("New game");
  await press(/guide/i);
  for (const step of ["Campaign", "Sides", "Rules", "Review"]) {
    for (const select of screen.queryAllByRole<HTMLSelectElement>("combobox")) {
      for (const option of [...select.options]) {
        fireEvent.change(select, { target: { value: option.value } });
        await settle();
        collect(`New game, ${step}`);
      }
    }
    collect(`New game, ${step}`);
    await press(/^(?:Next|Continue)/);
  }
  expect(screen.queryByText("Playtest prompt") !== null).toBe(true);
  await press("Setup editor");
  collect("Setup editor");
  await press(/^Back/);
  await press("Saved games");
  collect("Saved games");
  const menuItem = async (name: string): Promise<void> => {
    fireEvent.click(screen.getByRole("menuitem", { name: "Game" }));
    fireEvent.click(screen.getByRole("menuitem", { name }));
    await settle();
    await settle();
    collect(name);
  };
  await menuItem("Feedback review");
  expect(screen.getByRole("cell", { name: "KDP Zone" })).toBeTruthy();
  expect(screen.getByRole("cell", { name: "Rule ambiguity" })).toBeTruthy();
  await menuItem("Scores per round");
  await waitFor(() => { expect(screen.getAllByRole("cell", { name: "Test game" }).length).toBeGreaterThan(1); });
  collect("Scores per round");
  await menuItem("Experiment reports");
  cleanup();
  // A bot game: the opponent acts and the History drawer says why.
  let current = service.session(sessionId).head;
  for (let i = 0; i < 12 && service.history(sessionId).every((h) => h.bot.length === 0); i++) {
    const point = decisionPoint(engine, service.session(sessionId).ruleset, current.state);
    if (service.botToAct(sessionId) !== null) service.botStep(sessionId, current.actionId, current.stateHash, null);
    else service.submit(sessionId, point.kind === "auto" ? point.command : { type: "Pass", faction: "pkk" }, current.actionId, current.stateHash);
    current = service.session(sessionId).head;
  }
  render(<Play api={api} sessionId={sessionId} />);
  await screen.findByLabelText("Status");
  fireEvent.keyDown(document.body, { key: "h" });
  await waitFor(() => { expect(screen.getAllByLabelText("Why the bot chose this").length).toBeGreaterThan(0); });
  collect("Why the bot chose this");
  expect(faults()).toEqual([]);
  expect(kurdish.ruleset.spaces.length).toBeGreaterThan(0);
}, 60_000);
