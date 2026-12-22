// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RulebookPdf } from "./RulebookPdf.tsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("says which program is missing and stays usable", async () => {
  const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: "This computer does not have Pandoc." }), { status: 503 })));
  vi.stubGlobal("fetch", fetch);
  render(<RulebookPdf />);
  fireEvent.click(screen.getByRole("button", { name: "Rulebook PDF to print" }));
  expect(screen.getByRole("status").textContent).toContain("Making the PDF");
  expect((await screen.findByRole("alert")).textContent).toBe("This computer does not have Pandoc.");
  expect(fetch).toHaveBeenCalledWith("/api/rulebook.pdf", expect.objectContaining({ method: "POST", body: "{}" }));
  expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(false);
});
