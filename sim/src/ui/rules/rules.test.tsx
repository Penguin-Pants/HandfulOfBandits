// Rules screen: tabs, deep links, search and glossary links.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApiError, type RulesBook } from "../api.ts";
import { mockApi } from "../../../test/ui/mock-api.ts";
import { App } from "../App.tsx";
import { Rules } from "./Rules.tsx";

const markdown = [
  "# 1.0 Introduction", "", "## 1.5 Control", "", "Control is a strict majority (1.5).", "",
  "## 3.2 State Operations", "", "### 3.2.1 Train", "", "Train.", "", "## 4.2 State Special Activities", "", "### 4.2.1 Air Mobility", "", "Move pieces.", "",
  "# 9.0 Key Terms", "", "**Harm:** a marker count (1.5).", "", "**Office:** a party marker (4.2.1).",
].join("\n");
const book: RulesBook = { markdown, factions: [{ id: "state", name: "State", color: "#c62828", pieces: [{ id: "troops", count: 30, isBase: false, startPool: "available", states: [] }] }] };
const api = () => mockApi({ rulesBook: () => Promise.resolve(book) });

beforeEach(() => { window.location.hash = ""; });
afterEach(cleanup);

describe("Rules", () => {
  it("shows the contents and the rules text", async () => {
    render(<Rules api={api()} />);
    expect(await screen.findByRole("navigation", { name: "Contents" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: /1\.5 Control/ })[0]?.id).toBe("rule-1-5");
  });

  it("links a section reference to its anchor", async () => {
    render(<Rules api={api()} />);
    const text = await screen.findByLabelText("Rules text");
    expect(within(text).getAllByRole("link", { name: "1.5" })[0]?.getAttribute("href")).toBe("#rule-1-5");
  });

  it("opens the glossary tab from the hash and links each term to its rule", async () => {
    window.location.hash = "#glossary";
    render(<Rules api={api()} />);
    const link = await screen.findByRole("link", { name: "Rule 1.5" });
    expect(link.getAttribute("href")).toBe("#rule-1-5");
  });

  it("filters the glossary with the search box", async () => {
    window.location.hash = "#glossary";
    render(<Rules api={api()} />);
    await screen.findByText("Harm");
    fireEvent.change(screen.getByLabelText("Search the glossary"), { target: { value: "party" } });
    expect(screen.queryByText("Harm")).toBeNull();
    expect(screen.getByText("Office")).toBeTruthy();
  });

  it("lists search matches with a link to the section", async () => {
    render(<Rules api={api()} />);
    await screen.findByLabelText("Rules text");
    fireEvent.change(screen.getByLabelText("Search the rules"), { target: { value: "air mobility" } });
    const results = await screen.findByLabelText("Search results");
    expect(within(results).getAllByRole("link")[0]?.getAttribute("href")).toBe("#rule-4-2-1");
  });

  it("shows the faction sheet with pieces and operations", async () => {
    window.location.hash = "#factions";
    render(<Rules api={api()} />);
    await screen.findByRole("heading", { name: "State" });
    expect(screen.getByText("Troops")).toBeTruthy();
    expect(screen.getByRole("link", { name: "4.2.1 Air Mobility" }).getAttribute("href")).toBe("#rule-4-2-1");
  });

  it("reports a load failure", async () => {
    render(<Rules api={mockApi({ rulesBook: () => Promise.reject(new ApiError(0, "down", null)) })} />);
    await waitFor(() => { expect(screen.getByRole("alert").textContent).toContain("down"); });
  });
});

describe("Rules in the app shell", () => {
  it("leaves Rules when the hash is cleared and clears the hash when leaving through the menu", async () => {
    render(<App api={mockApi({ rulesBook: () => Promise.resolve(book) })} />);
    await screen.findByRole("heading", { name: "A Handful of Bandits" });
    act(() => { window.location.hash = "#rules"; });
    await screen.findByRole("navigation", { name: "Contents" });
    act(() => { window.location.hash = ""; });
    await screen.findByRole("heading", { name: "A Handful of Bandits" });
    act(() => { window.location.hash = "#glossary"; });
    await screen.findByRole("navigation", { name: "Rules views" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Game" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Home" }));
    await screen.findByRole("heading", { name: "A Handful of Bandits" });
    expect(window.location.hash).toBe("");
  });
});
