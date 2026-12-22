// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { turnOf } from "../../test/board.ts";
import { kurdish } from "../../test/kurdish-package.ts";
import { mockApi } from "../../test/ui/mock-api.ts";
import { menu } from "../../test/ui/menu.ts";
import { boardView } from "../server/view.ts";
import { ApiError, type BoardView, type Head, type NoteInput, type ReviewRow, type SessionRow } from "./api.ts";
import { NoteBar } from "./notes/NoteBar.tsx";
import { Play } from "./play/Play.tsx";
import { Review } from "./review/Review.tsx";
import { StateViewer } from "./state-viewer/StateViewer.tsx";

afterEach(cleanup);
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const focus = (): NoteInput["focus"] => ({ panel: "board", selectedSpace: null, selectedPieces: [], hoveredActionId: null });
const anchor = () => ({ anchor: "session" as const, actionId: null });
const state = turnOf("state");
const view = boardView(kurdish.ruleset, kurdish.data, state);
const head: Head = { actionId: "A1", stateHash: "h1", state, derived: null as never, view };
const session = () => Promise.resolve({ session: { name: "test", status: "active" } as SessionRow, head });
const legal = () => Promise.resolve({ faction: null, phase: "card", advance: false });
const row: ReviewRow = { annotationId: "N1", sessionId: "S", sessionName: "test", createdAt: "2026-11-07", anchor: "session", actionId: null, stateHash: null, categories: [], text: "old result", status: "open", faction: null, cardId: null, cardTitle: null, spaceNames: [], categoryNames: ["General observation"], version: null, rulesetVersion: null, spaces: [] };

it("preserves edits during a note save and refuses overlapping submissions", async () => {
  const pending = deferred<string>();
  const onSave = vi.fn(() => pending.promise);
  render(<NoteBar categories={[]} anchor={anchor} focus={focus} onSave={onSave} />);
  fireEvent.keyDown(window, { key: "n" });
  const box = screen.getByLabelText<HTMLTextAreaElement>("Note text");
  fireEvent.change(box, { target: { value: "submitted draft" } });
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.change(box, { target: { value: "new draft" } });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(onSave).toHaveBeenCalledTimes(1);
  await act(async () => { pending.resolve("N1"); await pending.promise; });
  expect(screen.getByLabelText<HTMLTextAreaElement>("Note text").value).toBe("new draft");
  expect(screen.getByText("Previous draft saved. Current edits are not saved.")).toBeTruthy();
});

it("does not clear a reopened note when an earlier save completes", async () => {
  const pending = deferred<string>();
  render(<NoteBar categories={[]} anchor={anchor} focus={focus} onSave={() => pending.promise} />);
  fireEvent.keyDown(window, { key: "n" });
  const box = screen.getByLabelText("Note text");
  fireEvent.change(box, { target: { value: "first" } });
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.keyDown(box, { key: "Escape" });
  fireEvent.keyDown(window, { key: "n" });
  fireEvent.change(screen.getByLabelText("Note text"), { target: { value: "second" } });
  await act(async () => { pending.resolve("N1"); await pending.promise; });
  expect(screen.getByLabelText<HTMLTextAreaElement>("Note text").value).toBe("second");
});

it("shows a note save error, retains the draft and permits retry", async () => {
  const onSave = vi.fn().mockRejectedValueOnce(new ApiError(0, "save unavailable", null)).mockResolvedValue("N1");
  render(<NoteBar categories={[]} anchor={anchor} focus={focus} onSave={onSave} />);
  fireEvent.keyDown(window, { key: "n" });
  const box = screen.getByLabelText<HTMLTextAreaElement>("Note text");
  fireEvent.change(box, { target: { value: "keep me" } });
  fireEvent.keyDown(box, { key: "Enter" });
  expect((await screen.findByRole("alert")).textContent).toContain("save unavailable");
  expect(box.value).toBe("keep me");
  fireEvent.keyDown(box, { key: "Enter" });
  await screen.findByText("Saved. This note is about the whole game.");
  expect(onSave).toHaveBeenCalledTimes(2);
});

it.each(["legal", "categories"] as const)("recovers a failed %s load and offers Home", async (method) => {
  const failing = vi.fn().mockRejectedValueOnce(new ApiError(0, "load unavailable", null)).mockImplementation(method === "legal" ? legal : () => Promise.resolve([]));
  const onExit = vi.fn();
  render(<Play api={mockApi({ session, legal, [method]: failing })} sessionId="S" onExit={onExit} />);
  expect((await screen.findByRole("alert")).textContent).toContain("load unavailable");
  fireEvent.keyDown(window, { key: "z", ctrlKey: true });
  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  expect(onExit).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("menuitem", { name: "Game" });
  expect(failing).toHaveBeenCalledTimes(2);
});

it("ignores old review responses and removes stale bulk selections during loading", async () => {
  const old = deferred<ReviewRow[]>();
  const latest = deferred<ReviewRow[]>();
  const review = vi.fn().mockResolvedValueOnce([row]).mockImplementationOnce(() => old.promise).mockImplementationOnce(() => latest.promise);
  render(<Review api={mockApi({ review })} onOpenState={vi.fn()} />);
  await screen.findByText("old result");
  fireEvent.click(screen.getByLabelText("Select all"));
  fireEvent.change(screen.getByLabelText("Words in the note"), { target: { value: "old" } });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Mark addressed" }).disabled).toBe(true);
  expect(screen.queryByText("old result")).toBeNull();
  fireEvent.change(screen.getByLabelText("Words in the note"), { target: { value: "new" } });
  await act(async () => { latest.resolve([{ ...row, text: "new result" }]); await latest.promise; });
  await act(async () => { old.resolve([row]); await old.promise; });
  expect(screen.queryByText("old result")).toBeNull();
  expect(screen.getByText("new result")).toBeTruthy();
});

it("shows review failures and retries the current filter", async () => {
  const review = vi.fn().mockRejectedValueOnce(new ApiError(0, "review unavailable", null)).mockResolvedValue([row]);
  render(<Review api={mockApi({ review })} onOpenState={vi.fn()} />);
  expect((await screen.findByRole("alert")).textContent).toContain("review unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("old result");
});

it("never shows an old board under the current state hash", async () => {
  const old = deferred<BoardView>();
  const stateView = vi.fn().mockImplementationOnce(() => old.promise).mockResolvedValue({ ...view, status: { ...view.status, cardIndex: 99 } });
  render(<StateViewer api={mockApi({ stateView })} sessionId="S" before="before" after="after" onBack={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Before" }));
  await screen.findByText(/Card 99\b/);
  await act(async () => { old.resolve(view); await old.promise; });
  expect(screen.getByText(/Card 99\b/)).toBeTruthy();
  expect(screen.queryByText(/Card 0\b/)).toBeNull();
});

it("can retry a failed state view", async () => {
  const stateView = vi.fn().mockRejectedValueOnce(new ApiError(0, "view unavailable", null)).mockResolvedValue(view);
  render(<StateViewer api={mockApi({ stateView })} sessionId="S" before={null} after="after" onBack={vi.fn()} />);
  expect((await screen.findByRole("alert")).textContent).toContain("view unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => { expect(screen.getByText(/Card 0\b/)).toBeTruthy(); });
});

it("keeps a new note draft when the post-save refresh fails", async () => {
  const saved = deferred<{ annotationId: string }>();
  const history = vi.fn().mockResolvedValueOnce([]).mockRejectedValue(new ApiError(0, "refresh unavailable", null));
  render(<Play api={mockApi({ session, legal, history, annotate: () => saved.promise })} sessionId="S" />);
  await screen.findByRole("menuitem", { name: "Game" });
    menu("Game", "Note");
  const box = screen.getByLabelText("Note text");
  fireEvent.change(box, { target: { value: "first" } });
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.change(box, { target: { value: "second" } });
  await act(async () => { saved.resolve({ annotationId: "N1" }); await saved.promise; });
  expect((await screen.findByRole("alert")).textContent).toContain("refresh unavailable");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Note text").value).toBe("second");
});

it("Report to Claude in Play calls api.feedback and sends no game command (AC1.1, T-ANN-04)", async () => {
  const feedback = vi.fn(() => Promise.resolve({ annotationId: "N7", prompt: "# Feedback from play" }));
  const submit = vi.fn();
  render(<Play api={mockApi({ session, legal, feedback, submit })} sessionId="S" />);
  await screen.findByRole("menuitem", { name: "Game" });
  menu("Game", "Note");
  const box = screen.getByLabelText("Note text");
  fireEvent.change(box, { target: { value: "Rally is wrong" } });
  fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
  await waitFor(() => { expect(feedback).toHaveBeenCalledWith("S", expect.objectContaining({ text: "Rally is wrong" })); });
  expect(submit).not.toHaveBeenCalled();
  expect(await screen.findByRole("dialog", { name: "Prompt for Claude Code" })).toBeTruthy();
});
