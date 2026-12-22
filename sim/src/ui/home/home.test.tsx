// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, okPackage } from "../../../test/ui/mock-api.ts";
import { Home } from "./Home.tsx";
import { startBlockers } from "./start-rule.ts";

// P2-13 component tests for the Start rule (08 s6): disabled with errors; PA warnings listed.
afterEach(cleanup);

describe("startBlockers", () => {
  it("allows a clean package and scenario, and ignores errors that block another scenario", () => {
    expect(startBlockers(okPackage, "short", "7")).toEqual([]);
  });
  it("blocks a blocked scenario, a package with errors, a bad seed and no package", () => {
    expect(startBlockers(okPackage, "full-campaign", "7")[0]).toMatch(/not ready to play/);
    expect(startBlockers({ ...okPackage, ok: false, issues: [{ level: "error", code: "V-REF", file: "map.yaml", path: "", id: null, message: "x" }] }, "short", "7")[0]).toMatch(/game data has errors/);
    expect(startBlockers(okPackage, "short", "-1")).toEqual(["The seed must be a whole number of 0 or more. Enter another seed."]);
    expect(startBlockers(undefined, "short", "1")).toEqual(["Choose a package."]);
  });
});

describe("Home", () => {
  it("opens on Campaign home and keeps the seed and rule choices across guided setup", async () => {
    const createSession = vi.fn(() => Promise.resolve({ sessionId: "S1", head: {} as never }));
    render(<Home api={mockApi({ createSession })} onOpen={vi.fn()} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "A Handful of Bandits" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start a new game" }));
    await screen.findByRole("button", { name: "Guided setup" });
    fireEvent.click(screen.getByText("Advanced options"));
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "42" } });
    fireEvent.click(screen.getByRole("button", { name: "Guided setup" }));
    fireEvent.click(screen.getByRole("button", { name: "Next · Sides" }));
    fireEvent.click(screen.getByRole("button", { name: "Next · Rules" }));
    fireEvent.change(screen.getByLabelText("PKK March into Restricted Syria–Bekaa"), { target: { value: "deny" } });
    fireEvent.click(screen.getByRole("button", { name: "Next · Review" }));
    expect(screen.getByText("42", { exact: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    await waitFor(() => {
      expect(createSession).toHaveBeenCalledWith(expect.objectContaining({ seed: 42, options: { syriaMarchRestricted: "deny" } }));
    });
  });

  it("enables Start for a clean scenario, disables it for the blocked full campaign, and lists PA warnings", async () => {
    render(<Home initialView="new" api={mockApi()} onOpen={vi.fn()} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    const start = await screen.findByRole("button", { name: "Start game" });
    await waitFor(() => { expect((start as HTMLButtonElement).disabled).toBe(false); });
    fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "full-campaign" } });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/not ready to play/)).toBeTruthy();
    fireEvent.click(screen.getByText("Advanced options"));
    expect(screen.getByText(/Rules that the printed text left open.*\(1\)/)).toBeTruthy();
  });

  it("starts a session with the seed, name and options, then opens it", async () => {
    const createSession = vi.fn(() => Promise.resolve({ sessionId: "S1", head: {} as never }));
    const onOpen = vi.fn();
    render(<Home initialView="new" api={mockApi({ createSession })} onOpen={onOpen} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    const start = await screen.findByRole("button", { name: "Start game" });
    await waitFor(() => { expect((start as HTMLButtonElement).disabled).toBe(false); });
    fireEvent.click(screen.getByText("Advanced options"));
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "42" } });
    fireEvent.click(start);
    await waitFor(() => { expect(onOpen).toHaveBeenCalledWith("S1"); });
    expect(createSession).toHaveBeenCalledWith({ dir: okPackage.dir, scenarioId: "short", seed: 42, name: "Short game (test), seed 42", options: {} });
  });

  it("starts a session on a saved variant and opens the setup editor", async () => {
    const createSession = vi.fn(() => Promise.resolve({ sessionId: "S2", head: {} as never }));
    const onSetup = vi.fn();
    const pkg = { ...okPackage, variants: [{ name: "thresholds-43-38", ok: true, hash: "c".repeat(64), issues: [], scenario: "short" }, { name: "broken", ok: false, hash: null, issues: [], scenario: null }, { name: "other", ok: true, hash: "e".repeat(64), issues: [], scenario: "full-campaign" }] };
    render(<Home initialView="new" api={mockApi({ createSession, packages: () => Promise.resolve([pkg]) })} onOpen={vi.fn()} onCheck={vi.fn()} onSetup={onSetup} onRules={vi.fn()} />);
    const start = await screen.findByRole("button", { name: "Start game" });
    await waitFor(() => { expect((start as HTMLButtonElement).disabled).toBe(false); });
    expect(screen.getByRole<HTMLOptionElement>("option", { name: "Test setup: Broken (has errors)" }).disabled).toBe(true);
    // A variant of another scenario is not offered (PR #130 review).
    expect(screen.queryByRole("option", { name: "Test setup: Other" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Setup variant"), { target: { value: "thresholds-43-38" } });
    fireEvent.click(start);
    await waitFor(() => { expect(createSession).toHaveBeenCalledWith({ dir: okPackage.dir, scenarioId: "short", seed: 1, name: "Short game (test), Thresholds 43 38, seed 1", options: {}, variant: "thresholds-43-38" }); });
    fireEvent.click(screen.getByText("Advanced options"));
    fireEvent.click(screen.getByRole("button", { name: "Setup editor" }));
    expect(onSetup).toHaveBeenCalledWith(pkg, "short");
  });
});

describe("Home theme content", () => {
  it("shows the unofficial mark, both faction cards and the disclaimer", async () => {
    render(<Home api={mockApi()} onOpen={vi.fn()} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    expect(screen.getByRole("img", { name: /Unofficial prototype/ })).toBeTruthy();
    expect(screen.getByText(/Not affiliated with GMT Games/)).toBeTruthy();
    expect(await screen.findByText(/Scores Support/)).toBeTruthy();
    expect(screen.getByText(/Scores Opposition/)).toBeTruthy();
    expect(screen.getByText(/Rules data version 0\.1\.0/)).toBeTruthy();
  });

  it("shows the latest save with its scenario, seed and bot, and continues it", async () => {
    const row = { session_id: "S9", name: "my-game", status: "active", scenario_id: "full-campaign", seed: 7, seats: JSON.stringify({ state: "S-ADAPT@4" }), updated_at: "2026-11-29T10:00:00.000Z" } as never;
    const onOpen = vi.fn();
    render(<Home api={mockApi({ sessions: () => Promise.resolve([row]) })} onOpen={onOpen} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    expect(await screen.findByText(/Full campaign · seed 7/)).toBeTruthy();
    expect(screen.getByText(/bot: Balanced/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onOpen).toHaveBeenCalledWith("S9");
  });

  it("disables a blocked scenario card and opens New game from a clean one", async () => {
    const clean = { ...okPackage, scenarios: [{ id: "ready", title: "Ready campaign", blockedBy: [], testOnly: false }, ...okPackage.scenarios.filter((s) => s.id === "full-campaign")] };
    render(<Home api={mockApi({ packages: () => Promise.resolve([clean]) })} onOpen={vi.fn()} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    const cards = await screen.findAllByRole("button", { name: "Use this scenario" });
    expect((cards[1] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cards[0] as HTMLButtonElement);
    expect(await screen.findByRole("heading", { name: "New game" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>("Scenario").value).toBe("ready");
  });

  it("clears the variant preview when a scenario card resets the setup", async () => {
    const pkg = { ...okPackage, scenarios: [{ id: "ready", title: "Ready campaign", blockedBy: [], testOnly: false }], variants: [{ name: "v1", ok: true, hash: "c".repeat(64), issues: [], scenario: null }] };
    const checkVariant = vi.fn(() => Promise.resolve({ ok: true, issues: [], hash: "c".repeat(64), changes: [{ kind: "level", space: "hakkari", id: null, face: null, from: 0, to: 1 }], setup: { spaces: [], factions: [], tracks: [] } } as never));
    render(<Home api={mockApi({ packages: () => Promise.resolve([pkg]), checkVariant })} onOpen={vi.fn()} onCheck={vi.fn()} onSetup={vi.fn()} onRules={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "New game" }));
    fireEvent.change(await screen.findByLabelText("Setup variant"), { target: { value: "v1" } });
    await waitFor(() => { expect(checkVariant).toHaveBeenCalled(); });
    fireEvent.click(screen.getByRole("button", { name: "Campaign home" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use this scenario" }));
    await screen.findByRole("heading", { name: "New game" });
    expect(screen.queryByText(/Changes from standard setup/)).toBeNull();
  });
});
