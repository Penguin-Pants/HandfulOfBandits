// @vitest-environment jsdom
// DEC-103 source selector: with none Available, a placing form lists map spaces to take from, never the target.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Fields } from "./PlanForm.tsx";

afterEach(cleanup);

const take = { key: "take:pkkBase", label: "Take from map", kind: "take" as const, piece: "pkkBase", options: ["kdp-zone", "hakkari"] };

describe("take field (DEC-103)", () => {
  it("lists sources other than the target and sets the chosen one", () => {
    const onChange = vi.fn();
    render(<Fields fields={[take]} values={{}} onChange={onChange} at="Hakkari" loc="hakkari" />);
    const group = screen.getByRole("group", { name: /Take .* from/ });
    expect(group.textContent).toContain("KDP Zone");
    expect(group.textContent).not.toContain("Hakkari");
    fireEvent.click(screen.getByRole("button", { name: /KDP Zone/ }));
    expect(onChange).toHaveBeenCalledWith("take:pkkBase", "kdp-zone");
  });

  it("shows a count stepper once a source is chosen", () => {
    render(<Fields fields={[take]} values={{ "take:pkkBase": "kdp-zone" }} onChange={vi.fn()} at="Hakkari" loc="hakkari" />);
    expect(screen.getByText("Pieces")).toBeTruthy();
  });
});
