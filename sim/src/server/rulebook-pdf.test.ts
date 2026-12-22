import { describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { rulebookPdf, type Run } from "./rulebook-pdf.ts";
import { SessionService } from "./service.ts";
import { openStore } from "../store/migrate.ts";

/** A computer without the named programs. Each call is recorded. */
function computer(without: (program: string, args: readonly string[]) => boolean): { readonly run: Run; readonly calls: string[] } {
  const calls: string[] = [];
  return { calls, run: (program, args) => { calls.push([program, ...args].join(" ")); return Promise.resolve(without(program, args) ? { ok: false, output: "raw program text" } : { ok: true, output: "" }); } };
}

describe("rulebook PDF (DEC-116)", () => {
  it.each([
    ["Python 3", (p: string) => p.startsWith("py")],
    ["PyYAML, a part of Python", (_: string, args: readonly string[]) => args.includes("import yaml")],
    ["Pandoc", (p: string) => p === "pandoc"],
    ["XeLaTeX", (p: string) => p === "xelatex"],
  ])("names the missing %s and does not start the build", async (name, without) => {
    const { run, calls } = computer(without);
    const error = await rulebookPdf(run).catch((e: unknown) => e as Error);
    expect((error as Error).message).toContain(`This computer does not have ${name}.`);
    expect((error as Error).message).not.toContain("raw program text");
    expect(calls.some((c) => c.includes("build-rulebook.py"))).toBe(false);
  });

  it("runs the setup rule, then the rulebook build, with the Python that works", async () => {
    const { run, calls } = computer((p) => p === "python3");
    const pdf = await rulebookPdf(run);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(calls.at(-2)).toContain("setup-sheet");
    expect(calls.at(-1)).toMatch(/^python .*build-rulebook\.py$/);
  });

  it("keeps the program output off the screen when the build fails", async () => {
    const { run } = computer((_, args) => args.some((a) => a.endsWith("build-rulebook.py")));
    await expect(rulebookPdf(run)).rejects.toMatchObject({ status: 500, message: expect.stringMatching(/^The PDF was not made\./) as string, detail: "raw program text" });
  });

  it.each([
    ["the Liberation fonts", 'The font "Liberation Serif" cannot be\nfound.'],
    ["each LaTeX package", "! LaTeX Error: File `tcolorbox.sty' not found."],
  ])("names %s when LaTeX reports it", async (name, output) => {
    const run: Run = (_, args) => Promise.resolve(args.some((a) => a.endsWith("build-rulebook.py")) ? { ok: false, output } : { ok: true, output: "" });
    await expect(rulebookPdf(run)).rejects.toMatchObject({ status: 503, message: expect.stringContaining(`does not have ${name}`) as string });
  });

  it("shares one build between requests at the same time, then builds again", async () => {
    const { run, calls } = computer(() => false);
    await Promise.all([rulebookPdf(run), rulebookPdf(run)]);
    expect(calls.filter((c) => c.includes("build-rulebook.py"))).toHaveLength(1);
    await rulebookPdf(run);
    expect(calls.filter((c) => c.includes("build-rulebook.py"))).toHaveLength(2);
  });

  it("refuses a request that another website can send", async () => {
    const app = buildApp(new SessionService(openStore(":memory:"), "."));
    const plain = await app.inject({ method: "POST", url: "/api/rulebook.pdf", headers: { "content-type": "text/plain" }, payload: "x" });
    const empty = await app.inject({ method: "POST", url: "/api/rulebook.pdf" });
    for (const r of [plain, empty]) { expect(r.statusCode).toBeGreaterThanOrEqual(400); expect(r.statusCode).toBeLessThan(500); }
    await app.close();
  });
});
