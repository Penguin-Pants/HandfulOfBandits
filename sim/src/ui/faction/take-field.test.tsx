// @vitest-environment jsdom
// DEC-103 source picker: map spaces to take from, never the target, several sources with a count each.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Fields } from "./PlanForm.tsx";

afterEach(cleanup);

const take = { key: "take:pkkBase", label: "Take from map", kind: "take" as const, piece: "pkkBase", options: ["kdp-zone", "puk-zone", "hakkari"], available: 0 };

describe("take field (DEC-103)", () => {
  it("with none Available, lists sources other than the target and adds a pressed one with count 1", () => {
    const onChange = vi.fn();
    render(<Fields fields={[take]} values={{}} onChange={onChange} at="Hakkari" loc="hakkari" />);
    const group = screen.getByRole("group", { name: /Take .* from$/ });
    expect(group.textContent).toContain("KDP Zone");
    expect(group.textContent).not.toContain("Hakkari");
    fireEvent.click(screen.getByRole("button", { name: "KDP Zone" }));
    expect(onChange).toHaveBeenCalledWith("take:pkkBase", "kdp-zone=1");
  });

  it("keeps several sources, each with its own count", () => {
    const onChange = vi.fn();
    render(<Fields fields={[take]} values={{ "take:pkkBase": "kdp-zone=2" }} onChange={onChange} at="Hakkari" loc="hakkari" />);
    expect(screen.getByRole("button", { name: "KDP Zone" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "PUK Zone" }));
    expect(onChange).toHaveBeenLastCalledWith("take:pkkBase", "kdp-zone=2,puk-zone=1");
    fireEvent.click(screen.getByRole("button", { name: "KDP Zone" }));
    expect(onChange).toHaveBeenLastCalledWith("take:pkkBase", "");
  });

  it("with some Available, stays behind a button until opened (Codex review on #218)", () => {
    const onChange = vi.fn();
    render(<Fields fields={[{ ...take, available: 1 }]} values={{}} onChange={onChange} at="Hakkari" loc="hakkari" />);
    expect(screen.queryByRole("group", { name: /Take .* from$/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Take PKK Base from map" }));
    expect(onChange).toHaveBeenCalledWith("take:pkkBase:open", "1");
  });
});
