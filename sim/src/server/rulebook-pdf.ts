// The printable rulebook (DEC-116): runs the steps of `make rulebook` and returns the PDF. The layout is the LaTeX
// one in docs/rules, so the button and the command give the same file. No other route starts a program.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ServiceError } from "./service.ts";

const REPO = join(import.meta.dirname, "..", "..", "..");
const RULES = join(REPO, "docs", "rules");
const PDF = join(RULES, "handful-of-bandits-rules-a4.pdf");
/** The first build on a computer makes the font cache, so it can take minutes. */
const BUILD_MS = 5 * 60_000;
const PROBE_MS = 20_000;

export interface RunResult {
  readonly ok: boolean;
  /** What the program printed, for the feedback report. */
  readonly output: string;
}
export type Run = (program: string, args: readonly string[], timeoutMs: number) => Promise<RunResult>;

const runProgram: Run = (program, args, timeoutMs) =>
  new Promise((resolve) => {
    execFile(program, [...args], { cwd: REPO, encoding: "utf8", timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, PYTHONUTF8: "1" } }, (error, stdout, stderr) => {
      resolve({ ok: error === null, output: `${stdout}${stderr}${error === null ? "" : `\n${error.message}`}` });
    });
  });

const missing = (what: string, detail: string): ServiceError =>
  new ServiceError(503, `This computer does not have ${what}. The PDF needs Python 3 with PyYAML, Pandoc, XeLaTeX and the Liberation fonts. Install the missing part, restart the app, then try again. The steps are in docs/rules/README.md.`, detail);

/** The name of Python 3 differs per system. On Windows, `python3` can be a link to the Store that only fails. */
async function python(run: Run): Promise<string> {
  let output = "";
  for (const name of ["python3", "python", "py"]) {
    const probe = await run(name, ["-c", "import sys; sys.exit(sys.version_info[0] != 3)"], PROBE_MS);
    if (probe.ok) return name;
    output += probe.output;
  }
  throw missing("Python 3", output);
}

async function build(run: Run): Promise<void> {
  const py = await python(run);
  const [yaml, pandoc, latex] = await Promise.all([run(py, ["-c", "import yaml"], PROBE_MS), run("pandoc", ["--version"], PROBE_MS), run("xelatex", ["--version"], PROBE_MS)]);
  if (!yaml.ok) throw missing("PyYAML, a part of Python", yaml.output);
  if (!pandoc.ok) throw missing("Pandoc", pandoc.output);
  if (!latex.ok) throw missing("XeLaTeX", latex.output);
  // `make setup-rule`, then `make rulebook`. Windows often has no make, so the steps run directly.
  const steps: readonly (readonly [string, readonly string[]])[] = [
    [process.execPath, [join(REPO, "sim", "src", "cli", "main.ts"), "setup-sheet", join(REPO, "game-packages", "kurdish-coin", "0.1.0"), "--rules", join(RULES, "prototype-rules.md")]],
    [py, [join(RULES, "build-rulebook.py")]],
  ];
  for (const [program, args] of steps) {
    const step = await run(program, args, BUILD_MS);
    if (step.ok) continue;
    if (/font .* cannot be found/i.test(step.output.replace(/\s+/g, " "))) throw missing("the Liberation fonts", step.output.slice(-4000));
    if (/\.sty' not found/.test(step.output)) throw missing("each LaTeX package that the rulebook uses", step.output.slice(-4000));
    throw new ServiceError(500, "The PDF was not made. Close the PDF if it is open in another program, then try again. If it fails again, report it with a note.", step.output.slice(-4000));
  }
}

let running: Promise<void> | null = null;

/** Build the PDF from the current rules and cards. A second request during a build waits for the same build. */
export async function rulebookPdf(run: Run = runProgram): Promise<Buffer> {
  running ??= build(run).finally(() => { running = null; });
  await running;
  return readFileSync(PDF);
}
