// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { turnOf } from "../../../test/board.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { boardView } from "../../server/view.ts";
import { ApiError, type Api } from "../api.ts";
import { SignalPrompt, SIGNAL_SETTING, signalEnabled } from "./SignalPrompt.tsx";

// Propaganda prompt (P4-14; 07 s4.4): asks once per round, stores a `legal-politics-signal` note.
afterEach(() => { cleanup(); localStorage.clear(); });
const view = boardView(kurdish.ruleset, kurdish.data, turnOf("state"));
const focus = { panel: "board", selectedSpace: null, selectedPieces: [], hoveredActionId: null } as const;
const note = (round: number, categories: string[], actionId = "a1") => ({ action_id: actionId, context: JSON.stringify({ campaign: view.status.campaign, propaganda_round: round }), category_ids: JSON.stringify(categories) });
const render_ = (notes: unknown[]) => {
  const annotate = vi.fn().mockResolvedValue({ annotationId: "n" });
  const api = { annotations: vi.fn().mockResolvedValue(notes), annotate } as unknown as Api;
  render(<SignalPrompt api={api} sessionId="s" view={view} headActionId="a1" pathIds={["a0", "a1"]} focus={focus} />);
  return annotate;
};

it("is off by default and on with the setting", () => {
  expect(signalEnabled()).toBe(false);
  localStorage.setItem(SIGNAL_SETTING, "on");
  expect(signalEnabled()).toBe(true);
});

it("asks once: Yes saves a y note anchored to the head action, then the question goes away", async () => {
  const annotate = render_([]);
  fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
  await waitFor(() => { expect(screen.queryByLabelText("Legal Politics signal")).toBeNull(); });
  expect(annotate).toHaveBeenCalledWith("s", { anchor: "executed", actionId: "a1", text: "y", categoryIds: ["legal-politics-signal"], focus });
});

it("No saves an n note", async () => {
  const annotate = render_([]);
  fireEvent.click(await screen.findByRole("button", { name: "No" }));
  await waitFor(() => { expect(annotate).toHaveBeenCalled(); });
  expect(annotate.mock.calls[0]?.[1]).toMatchObject({ text: "n" });
});

it("does not ask again when this round already has an answer, but asks for another round", async () => {
  render_([note(view.status.propagandaRound, ["legal-politics-signal"])]);
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Yes" })).toBeNull(); });
  cleanup();
  render_([note(view.status.propagandaRound + 1, ["legal-politics-signal"]), note(view.status.propagandaRound, ["balance"])]);
  expect(await screen.findByRole("button", { name: "Yes" })).toBeTruthy();
});

it("says that an answer was not saved and keeps the question, or that the earlier answer did not load", async () => {
  const down = () => Promise.reject(new ApiError(0, "The app cannot reach its server.", null));
  const show = (api: Partial<Api>) => render(<SignalPrompt api={api as Api} sessionId="s" view={view} headActionId="a1" pathIds={["a0", "a1"]} focus={focus} />);
  show({ annotations: () => Promise.resolve([]), annotate: down });
  fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Your answer was not saved. The app cannot reach its server. Select Yes or No again.");
  expect(screen.getByRole("button", { name: "Yes" })).toBeTruthy();
  cleanup();
  show({ annotations: down });
  expect((await screen.findByRole("alert")).textContent).toBe("Your earlier answer did not load. The app cannot reach its server.");
});

it("asks again after a fork when the earlier answer is on another branch", async () => {
  render_([note(view.status.propagandaRound, ["legal-politics-signal"], "other-branch")]);
  expect(await screen.findByRole("button", { name: "Yes" })).toBeTruthy();
});
