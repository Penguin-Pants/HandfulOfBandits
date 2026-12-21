// Home Start rule (08 s6): Start is disabled while the package has errors or the scenario is blocked.
import type { PackageSummary } from "../api.ts";

/** Reasons Start is disabled. Empty: Start is enabled. */
export function startBlockers(pkg: PackageSummary | undefined, scenarioId: string, seed: string): string[] {
  if (pkg === undefined) return ["Choose a package."];
  const out: string[] = [];
  const errors = pkg.issues.filter((i) => i.level === "error" && i.scenario === undefined);
  if (!pkg.ok || errors.length > 0) out.push("The game data has errors. Open the package check to see them.");
  const scenario = pkg.scenarios.find((s) => s.id === scenarioId);
  if (scenario === undefined) out.push("Choose a scenario.");
  else if (scenario.blockedBy.length > 0) out.push("This scenario is not ready to play. Choose another scenario, or open the package check to see the reasons.");
  if (!/^\d+$/.test(seed) || !Number.isSafeInteger(Number(seed))) out.push("The seed must be a whole number of 0 or more. Enter another seed.");
  return out;
}
