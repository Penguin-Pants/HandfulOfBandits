// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Download } from "./Download.tsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("says in the app why a file was not saved", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: "This saved game no longer exists." }), { status: 404 }))));
  render(<Download href="/api/x.csv">Your notes</Download>);
  fireEvent.click(screen.getByRole("link", { name: "Your notes" }));
  expect((await screen.findByRole("alert")).textContent).toBe('The file "Your notes" was not saved. This saved game no longer exists.');
});

it("saves the file under the name that the server gives", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("a,b", { headers: { "content-disposition": 'attachment; filename="notes.csv"' } }))));
  Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined });
  const saved: string[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
  render(<Download href="/api/x.csv">Your notes</Download>);
  fireEvent.click(screen.getByRole("link", { name: "Your notes" }));
  await vi.waitFor(() => { expect(saved).toEqual(["notes.csv"]); });
  expect(screen.queryByRole("alert")).toBeNull();
  click.mockRestore();
});

it("says how to go on when the app does not answer", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fetch failed"))));
  render(<Download href="/api/x.csv">Your notes</Download>);
  fireEvent.click(screen.getByRole("link", { name: "Your notes" }));
  const text = (await screen.findByRole("alert")).textContent;
  expect(text).toMatch(/^The file "Your notes" was not saved\. The app cannot reach its server/);
  expect(text).not.toContain("fetch failed");
});
