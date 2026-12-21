// Package loader (04 s9, s10.2). readPackageDir does the file I/O. loadPackage is pure:
// schema check, cross-file checks, content hash and Ruleset (DEC-37).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { canonicalHash } from "../engine/core/canonical.ts";
import { own, SINGLE_FACE } from "../engine/core/state.ts";
import { markersIn } from "../engine/core/terms.ts";
import type { Card, CardSide, Ruleset, RulesetScenario } from "../engine/core/types.ts";
import { parsePackageFile, type PackageFile } from "./schema/index.ts";
import { validatePackage, type PackageData, type PackageIssue } from "./validate.ts";

const CORE_FILES = ["manifest", "parameters", "factions", "pieces", "map", "tracks", "markers", "victory", "sequence"] as const;
/** Read when present. A package without them is valid. */
const OPTIONAL_FILES = ["assumptions", "rules"] as const;
const SCENARIO_DIR = "scenarios";
const CARD_DIR = "cards";
/** Variant overlays (audit Plan 4 V1). Not package content: variant.ts reads them. */
export const VARIANT_DIR = "variants";
/** Folders whose `*.yaml` files the loader reads, with the schema of each file. */
const LIST_DIRS = [
  [SCENARIO_DIR, "scenario"],
  [CARD_DIR, "cards"],
] as const;

/** Parsed YAML by package path (`/` separators). A file that failed to parse holds its issues instead. */
export interface RawPackage {
  readonly files: Readonly<Record<string, unknown>>;
  readonly issues: readonly PackageIssue[];
}

export type LoadResult =
  | { readonly ok: true; readonly data: PackageData; readonly hash: string; readonly ruleset: Ruleset; readonly issues: readonly PackageIssue[] }
  | { readonly ok: false; readonly issues: readonly PackageIssue[] };

const READ_ROOT = new Set([...CORE_FILES, ...OPTIONAL_FILES].map((file) => `${file}.yaml`));
/** Root entries that are not read and need no warning. */
const QUIET_ROOT = new Set([SCENARIO_DIR, CARD_DIR, VARIANT_DIR, "map", "CHANGELOG.md"]);

export function readError(path: string, e: unknown): PackageIssue {
  const code = (e as NodeJS.ErrnoException).code ?? "unknown error";
  return { level: "error", code: "V-SCHEMA", file: path, path: "", id: null, message: `Cannot read this entry (${code}).` };
}

/** Sorted names in `dir`. An absent folder has none; any other read failure is an issue. */
function entries(dir: string, path: string, issues: PackageIssue[]): string[] {
  try {
    return readdirSync(dir).sort();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") issues.push(readError(path, e));
    return [];
  }
}

/**
 * Read the core files and `scenarios/*.yaml`. Every other entry gets a warning, so a misnamed
 * file is never skipped in silence. Sequence, actions and cards have no schema yet (DEC-40).
 * Optional files (assumptions, rules) are read when present.
 */
export function readPackageDir(dir: string): RawPackage {
  const files: Record<string, unknown> = {};
  const issues: PackageIssue[] = [];
  const root = entries(dir, ".", issues);
  const listed = LIST_DIRS.flatMap(([folder]) => entries(join(dir, folder), folder, issues).map((name) => `${folder}/${name}`));
  const paths = [...root.filter((name) => READ_ROOT.has(name)), ...listed.filter((path) => path.endsWith(".yaml"))];
  const unread = [...root.filter((name) => !READ_ROOT.has(name) && !QUIET_ROOT.has(name)), ...listed.filter((path) => !path.endsWith(".yaml"))];
  for (const path of unread.sort()) {
    issues.push({ level: "warning", code: "V-SCHEMA", file: path, path: "", id: null, message: "Not read. The loader reads only the core files and scenarios/*.yaml." });
  }
  for (const path of paths) {
    let text: string;
    try {
      text = readFileSync(join(dir, ...path.split("/")), "utf8");
    } catch (e) {
      issues.push(readError(path, e));
      continue;
    }
    const parsed = parseYaml(text);
    if ("data" in parsed) files[path] = parsed.data;
    else issues.push({ level: "error", code: "V-SCHEMA", file: path, path: "", id: null, message: parsed.message });
  }
  return { files, issues };
}

/** Parsed YAML, or a one-line message for its first error with its line number. */
export function parseYaml(text: string): { readonly data: unknown } | { readonly message: string; readonly line: number | null } {
  const doc = parseDocument(text);
  const first = doc.errors[0];
  // First line only: the yaml message ends with a multi-line source excerpt.
  return first === undefined ? { data: doc.toJS() } : { message: `YAML error: ${(first.message.split("\n")[0] ?? "").replace(/:$/, "")}.`, line: first.linePos?.[0].line ?? null };
}

/** Nearest `id` field on the way down a path, so a schema issue names its element. */
function idAt(data: unknown, path: string): string | null {
  let node = data;
  let found: string | null = null;
  for (const key of path === "" ? [] : path.split(".")) {
    if (typeof node !== "object" || node === null) break;
    node = (node as Record<string, unknown>)[key];
    const id = typeof node === "object" && node !== null ? (node as Record<string, unknown>)["id"] : undefined;
    if (typeof id === "string") found = id;
  }
  return found;
}

/** V-SCHEMA for every file, then cross-file checks, hash and Ruleset. */
export function loadPackage(raw: RawPackage): LoadResult {
  const issues: PackageIssue[] = [...raw.issues];
  const parsed: Record<string, unknown> = {};
  const check = (file: PackageFile, path: string): void => {
    if (!(path in raw.files)) {
      if (!raw.issues.some((issue) => issue.file === path)) {
        issues.push({ level: "error", code: "V-SCHEMA", file: path, path: "", id: null, message: "File is missing." });
      }
      return;
    }
    const data = raw.files[path];
    const result = parsePackageFile(file, data);
    if (result.ok) {
      parsed[path] = result.value;
    } else {
      for (const issue of result.issues) {
        issues.push({ level: "error", code: "V-SCHEMA", file: path, path: issue.path, id: idAt(data, issue.path), message: issue.message });
      }
    }
  };
  for (const file of CORE_FILES) check(file, `${file}.yaml`);
  for (const file of OPTIONAL_FILES) if (`${file}.yaml` in raw.files) check(file, `${file}.yaml`);
  const pathsIn = (folder: string): string[] => Object.keys(raw.files).filter((path) => path.startsWith(`${folder}/`)).sort();
  for (const [folder, file] of LIST_DIRS) for (const path of pathsIn(folder)) check(file, path);
  const scenarioPaths = pathsIn(SCENARIO_DIR);
  if (issues.some((issue) => issue.level === "error")) return { ok: false, issues };

  const data: PackageData = {
    manifest: parsed["manifest.yaml"] as PackageData["manifest"],
    parameters: parsed["parameters.yaml"] as PackageData["parameters"],
    factions: parsed["factions.yaml"] as PackageData["factions"],
    pieces: parsed["pieces.yaml"] as PackageData["pieces"],
    map: parsed["map.yaml"] as PackageData["map"],
    tracks: parsed["tracks.yaml"] as PackageData["tracks"],
    markers: parsed["markers.yaml"] as PackageData["markers"],
    victory: parsed["victory.yaml"] as PackageData["victory"],
    sequence: parsed["sequence.yaml"] as PackageData["sequence"],
    ...("assumptions.yaml" in parsed ? { assumptions: parsed["assumptions.yaml"] as NonNullable<PackageData["assumptions"]> } : {}),
    ...("rules.yaml" in parsed ? { rules: parsed["rules.yaml"] as NonNullable<PackageData["rules"]> } : {}),
    cards: Object.fromEntries(pathsIn(CARD_DIR).map((path) => [path, parsed[path] as PackageData["cards"][string]])),
    scenarios: Object.fromEntries(scenarioPaths.map((path) => [path, parsed[path] as PackageData["scenarios"][string]])),
  };
  // 04 s10.2: hash the normalized content, so whitespace and comments do not change it.
  const hash = canonicalHash(packageContent(data));
  issues.push(...validatePackage(data));
  // A scenario-scoped error blocks only its scenario (DEC-51).
  if (issues.some((issue) => issue.level === "error" && issue.scenario === undefined)) return { ok: false, issues };
  return { ok: true, data, hash, ruleset: compileRuleset(data, hash, issues), issues };
}

/**
 * Normalized package content by file path: the value the package hash covers. Its canonical JSON
 * is what the store saves (04 s10.3); `loadPackage({files: content, issues: []})` loads it again.
 */
export function packageContent(data: PackageData): Record<string, unknown> {
  const { scenarios, cards, ...core } = data;
  return { ...Object.fromEntries(Object.entries(core).map(([file, value]) => [`${file}.yaml`, value])), ...cards, ...scenarios };
}

/** The fields core reads (types.ts). Absent flip states and sides become empty lists. */
/** The ruleset a session plays: its stored options replace the scenario defaults (04 s10.3). */
export function withSessionOptions(ruleset: Ruleset, scenarioId: string, options: Readonly<Record<string, string | number>>): Ruleset {
  const scenario = ruleset.scenarios[scenarioId];
  if (scenario === undefined) return ruleset;
  const merged = { ...scenario.options, ...options };
  return { ...ruleset, scenarios: { ...ruleset.scenarios, [scenarioId]: { ...scenario, options: merged, thresholds: optionThresholds(scenario.thresholds, scenario.options, merged) } } };
}

/** Option prefix that sets a faction threshold, for example `threshold.state` (DEC-24). */
const THRESHOLD_OPTION = "threshold.";

/**
 * Thresholds with each `threshold.<faction>` option applied. Only options the scenario lists apply,
 * so other scenarios ignore them. A Home screen pick arrives as text.
 */
function optionThresholds(
  thresholds: Readonly<Record<string, number>>,
  listed: Readonly<Record<string, string | number>>,
  options: Readonly<Record<string, string | number>>,
): Record<string, number> {
  const out = { ...thresholds };
  for (const [key, value] of Object.entries(options)) {
    if (!key.startsWith(THRESHOLD_OPTION) || !Object.hasOwn(listed, key)) continue;
    const n = Number(value);
    if (!Number.isSafeInteger(n)) throw new RangeError(`Option "${key}" needs an integer, not "${String(value)}"`);
    out[key.slice(THRESHOLD_OPTION.length)] = n;
  }
  return out;
}

export function compileRuleset(data: PackageData, packageHash: string, issues: readonly PackageIssue[] = []): Ruleset {
  const parameters = Object.fromEntries(data.parameters.map((p) => [p.id, p.value ?? null]));
  return {
    packageHash,
    rulesetVersion: data.manifest.rulesetVersion,
    factions: data.factions.map((f) => ({ id: f.id, kind: f.kind, resourcesTrack: f.resourcesTrack ?? null })),
    pieces: data.pieces.map((p) => ({
      id: p.id,
      faction: p.faction,
      count: p.count,
      states: p.states ?? [],
      placedAs: p.placedAs ?? null,
      startPool: p.startPool,
      countsForControl: p.countsForControl,
    })),
    spaces: data.map.spaces.map((s) => ({ id: s.id, name: s.name, hasSupportScale: s.hasSupportScale, kind: s.kind, terrain: s.terrain ?? null, pop: s.pop, tags: s.tags ?? [] })),
    tracks: data.tracks.map((t) => {
      if (t.kind === "ordinal") return { id: t.id, kind: t.kind, steps: t.steps };
      // V-PARAM guarantees an integer cost for every overflow.
      const cost = t.overflow === undefined ? undefined : parameters[t.overflow.costParam];
      const overflow = t.overflow === undefined || typeof cost !== "number" ? null : { track: t.overflow.track, cost };
      return { id: t.id, kind: t.kind, min: t.min, max: t.max, overflow };
    }),
    markers: data.markers.map((m) => ({ id: m.id, count: m.count, sides: m.sides ?? [], blocks: m.blocks ?? [], capsLevel: m.capsLevel ?? null })),
    stacking: data.map.stacking.filter((r) => r.setupOnly !== true).map((r) => ({
      pieces: r.pieces,
      max: r.max,
      spaceKind: r.spaceKind ?? null,
      terrain: r.terrain ?? null,
      spaces: r.spaces ?? null,
    })),
    levelRange: data.map.supportLevels === undefined ? 0 : (data.map.supportLevels.length - 1) / 2,
    parameters,
    victory: data.victory,
    sequence: {
      model: data.sequence.model,
      boxes: data.sequence.boxes.map((b) => b.id),
      adjacency: data.sequence.adjacency.map(([a, b]) => [a ?? "", b ?? ""] as const),
      swapAfter: data.sequence.swapAfter,
      firstEligibleAtStart: data.sequence.firstEligibleAtStart,
      passIncome: data.sequence.passIncome,
      propagandaPhases: data.sequence.propagandaPhases,
    },
    harmMarkers: markersIn(Object.values(data.victory.harmCount).flat()),
    links: data.map.links.map((l) => ({ a: l.a, b: l.b, kind: l.kind })),
    cards: Object.fromEntries(Object.values(data.cards).flat().map((c) => [c.id, compileCard(c)])),
    scenarios: Object.fromEntries(
      Object.values(data.scenarios).map((s) => [s.id, compileScenario(data, s, issues.filter((i) => i.scenario === s.id).map((i) => `${i.code} ${i.id ?? ""}: ${i.message}`))]),
    ),
  };
}

type FaceCountsData = number | Readonly<Record<string, number>>;

/** A bare count is on the given face (DEC-40). */
function faces(counts: Readonly<Record<string, FaceCountsData>> | undefined, face: (type: string) => string): Record<string, Record<string, number>> {
  return Object.fromEntries(Object.entries(counts ?? {}).map(([type, n]) => [type, typeof n === "number" ? { [face(type)]: n } : { ...n }]));
}

function compileCard(card: PackageData["cards"][string][number]): Card {
  const side = (s: typeof card.unshaded): CardSide | null =>
    s === undefined ? null : { text: s.text, owner: s.owner, effects: s.effects, blockOnly: s.blockOnly, executors: s.executors ?? null };
  return {
    id: card.id,
    campaign: card.campaign,
    title: card.title,
    flavor: card.flavor ?? null,
    type: card.type,
    mandatory: card.mandatory,
    deckEligible: card.deckEligible,
    always: card.always,
    precondition: card.precondition ?? null,
    unshaded: side(card.unshaded),
    shaded: side(card.shaded),
    chainAfter: card.chainAfter,
    encoded: card.encoding.status === "encoded",
  };
}

type ScenarioData = PackageData["scenarios"][string];

/**
 * The scenario's Available pool, or when it gives none the derived one (audit Plan 4 V1): each piece
 * total minus the pieces on the map minus Out of Play. V-PIECES rejects a negative result.
 */
function availablePool(data: PackageData, scenario: ScenarioData): Record<string, number> {
  if (scenario.available !== undefined) return scenario.available;
  const onMap = new Map<string, number>();
  for (const setup of Object.values(scenario.spaces)) {
    for (const [type, n] of Object.entries(setup.pieces ?? {})) onMap.set(type, (onMap.get(type) ?? 0) + (typeof n === "number" ? n : Object.values(n).reduce((a, b) => a + b, 0)));
  }
  // Zero entries stay out, as in a written pool: the engine reads an absent entry as 0.
  return Object.fromEntries(data.pieces.map((p) => [p.id, p.count - (onMap.get(p.id) ?? 0) - (own(scenario.outOfPlay, p.id) ?? 0)] as const).filter(([, n]) => n !== 0));
}

export function compileScenario(data: PackageData, scenario: ScenarioData, blockedBy: readonly string[] = []): RulesetScenario {
  const placedAs = new Map(data.pieces.map((p) => [p.id, p.placedAs ?? SINGLE_FACE]));
  return {
    finalRound: scenario.finalRound,
    pileSize: scenario.pileSize ?? null,
    propagandaLast: scenario.propagandaLast ?? false,
    excludedCards: (scenario.excludedCards ?? []).map((e) => e.card),
    pivotals: scenario.pivotals ?? null,
    options: scenario.options ?? {},
    testOnly: scenario.testOnly ?? false,
    blockedBy,
    campaigns: scenario.campaigns,
    tracks: scenario.tracks,
    spaces: Object.fromEntries(
      Object.entries(scenario.spaces).map(([id, s]) => [
        id,
        { level: s.level ?? null, pieces: faces(s.pieces, (type) => placedAs.get(type) ?? SINGLE_FACE), markers: faces(s.markers, () => SINGLE_FACE) },
      ]),
    ),
    available: availablePool(data, scenario),
    outOfPlay: scenario.outOfPlay ?? {},
    flags: scenario.flags ?? {},
    thresholds: scenario.thresholds ?? {},
  };
}
