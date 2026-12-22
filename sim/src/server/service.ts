// Session service (11 P2-11; 03 s4): wraps the engine and the store. The only writer to SQLite.
// A session reloads its rules from the stored package content (04 s10.3, DEC-12). A changed code
// fingerprint forces a replay check on first load (DEC-19): identical resumes, else read-only.
import { searchAnnotations } from "../store/search.ts";
import { backupStore } from "../store/backup.ts";
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { buildContext } from "../annotate/context.ts";
import { lookupRule, ruleIndexOf, ruleSource } from "../annotate/rule-index.ts";
import type { UiFocus } from "../annotate/types.ts";
import { derive } from "../engine/coin/derive.ts";
import { rallyAgitationPosition } from "../engine/coin/ops/choose-operation.ts";
import { canAgitate } from "../engine/coin/ops/pkk/agitation.ts";
import { rallyOptions } from "../engine/coin/ops/pkk/rally-options.ts";
import type { CommandValidation } from "./api-types.ts";
import { coinHandlers } from "../engine/coin/handlers.ts";
import { activeFaction, legalBoxes, responderBoxes, sequenceViolations } from "../engine/coin/sequence/ct.ts";
import { actionName, boxName, cite, factionName } from "../engine/coin/say.ts";
import { legalOps, whyNoLocation } from "../engine/coin/stop-rules.ts";
import { canonicalJson } from "../engine/core/canonical.ts";
import type { ResolutionStep } from "../engine/core/exec.ts";
import type { AnyCommand, GameState, JsonObject, JsonValue, Ruleset, ValidationResult } from "../engine/core/types.ts";
import { createEngine, type Engine } from "../engine/index.ts";
import { botDecisionsOf, saveBotDecisions } from "../store/repos/bot-decisions.ts";
import { replaySteps } from "../engine/replay.ts";
import { loadPackage, packageContent, parseYaml, readPackageDir, withSessionOptions, type LoadResult } from "../package/load.ts";
import { loadSavedVariant, readVariant, resolveVariant, VARIANT_NAME, variantNames, writeVariant } from "../package/variant.ts";
import { parsePackageFile } from "../package/schema/index.ts";
import { checkVariant, editorYaml, variantSummary, type VariantCheck, type VariantSummary } from "./variants.ts";
import type { PackageData, PackageIssue } from "../package/validate.ts";
import type { Db } from "../store/migrate.ts";
import { branchHistory, continueAction, commitAction, getAction, storedSteps, type ActionKind, type ActionRow } from "../store/repos/actions.ts";
import { listAnnotations, saveAnnotation, setAnnotationStatus, type Anchor, type AnnotationRow, type NoteStatus } from "../store/repos/annotations.ts";
import { listCategories, type CategoryRow } from "../store/repos/categories.ts";
import { listCommands } from "../store/repos/commands.ts";
import { listEntries, logEntriesOf, type LogEntryRow } from "../store/repos/log-entries.ts";
import { saveMetrics } from "../store/repos/metrics.ts";
import { loadPackageContent, savePackageVersion } from "../store/repos/packages.ts";
import { clearSessionLog, deleteSavedSession } from "../store/repos/session-deletion.ts";
import { createBranch, createSession, getSession, type SessionRow } from "../store/repos/sessions.ts";
import { loadState } from "../store/repos/states.ts";
import { actionHandlers } from "../engine/coin/ops/registry.ts";
import { codeFingerprint } from "../package/fingerprint.ts";
import type { Cause } from "./cause.ts";
import { enrichEntries, reviewSteps, type BotReview } from "./bot-review.ts";
import { operationState } from "../engine/coin/ops/choose-operation.ts";
import { formsFor } from "./forms.ts";
import { filterRows, reviewRow, type ReviewFilter, type ReviewRow } from "./review.ts";
import { undoLast, type UndoResult } from "./undo.ts";
import { plainText, printedRule, type PrintedRef, type PrintedRule } from "./rulebook.ts";
import { entryText } from "./text.ts";
import { agitationControls, boardView, type BoardView } from "./view.ts";
import { lacksSwitches } from "../engine/coin/switches.ts";

export const APP_VERSION = "0.1.0";

/** A stored log entry with what caused it, the title of the card it names, its printed rule and the note of a test rule. */
export type HistoryEntry = LogEntryRow & { readonly cause: Cause | null; readonly cardTitle: string | null; readonly rule: PrintedRef | null; readonly testRule: string | null; /** Text of a card note without design codes. */ readonly note: string | null };

/** A request the service refuses; the HTTP layer maps `status`. A screen shows `message`, never `detail`. */
export class ServiceError extends Error {
  readonly status: number;
  readonly detail: unknown;
  constructor(status: number, message: string, detail: unknown = null) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

/** For a failure with no better words. The cause goes to the server console and to `detail`. */
export const UNEXPECTED = "The server had an unexpected problem. Reload the page and try again. If the message returns, report it with a note.";
export const NO_GAME = "This saved game does not exist. Return to Home and select another game.";
export const BAD_DATA = "The game data has errors, so the app cannot use it. Open the package check on Home to see them.";
const READ_ONLY = "This saved game is read-only, because the rules in the app changed after it was played. You can look at it, but you cannot change it. Start a new game to play.";
const NO_ACTION = "That action is not in this game. Reload the page and select an action again.";
const unreadable = (name: string): string => `The app cannot read the variant "${name}". Its file is missing or damaged. Choose another variant or save it again.`;
const NO_RUN = "This experiment run or game is not available. Reload the list and select another one.";

/** A request that the app built wrong. `detail` names the field for the feedback report; the text does not. */
export function badRequest(detail: string): ServiceError {
  return new ServiceError(400, "The app sent an incomplete request. Reload the page and try again. If the message returns, report it with a note.", detail);
}

export interface PackageSummary {
  readonly dir: string;
  readonly packageId: string | null;
  readonly version: string | null;
  readonly title: string | null;
  readonly hash: string | null;
  readonly ok: boolean;
  readonly issues: readonly PackageIssue[];
  readonly scenarios: readonly { readonly id: string; readonly title: string; readonly blockedBy: readonly string[]; readonly testOnly: boolean }[];
  /** Prototype assumptions listed at session start (02 s3 item 4). */
  readonly assumptions: readonly { readonly id: string; readonly text: string; readonly status: string }[];
  readonly options: Readonly<Record<string, readonly (string | number)[]>>;
  /** Saved variants in the package's variants folder (audit Plan 4 V2). */
  readonly variants: readonly VariantSummary[];
}

export interface Head {
  readonly actionId: string;
  readonly stateHash: string;
  readonly state: GameState;
  readonly derived: ReturnType<typeof derive>;
  /** Board and status view model (08 s3). */
  readonly view: BoardView;
}

interface CommandResult {
  readonly actionId: string;
  readonly head: Head;
  readonly entries: readonly LogEntryRow[];
  readonly review?: BotReview;
}

const KIND: Readonly<Record<string, ActionKind>> = { ChooseEvent: "cardChoice", ChooseOperation: "cardChoice", Pass: "cardChoice", DeclareCeasefire: "cardChoice", PlayPivotal: "pivotal", PropagandaChoice: "propagandaChoice", Advance: "advance" };

function summarize(data: PackageData, dir: string, result: LoadResult): PackageSummary {
  const ruleset = result.ok ? result.ruleset : null;
  const variants = result.ok ? variantNames(dir).map((name) => variantSummary(name, loadSavedVariant(result, dir, name))) : [];
  return {
    dir,
    packageId: data.manifest.packageId,
    version: data.manifest.version,
    title: data.manifest.title,
    hash: result.ok ? result.hash : null,
    ok: result.ok,
    issues: result.issues,
    scenarios: Object.values(data.scenarios).map((s) => ({ id: s.id, title: s.title, blockedBy: ruleset?.scenarios[s.id]?.blockedBy ?? [], testOnly: s.testOnly ?? false })),
    assumptions: (data.assumptions ?? []).map((a) => ({ id: a.id, text: plainText(ruleset, a.text), status: a.status })),
    options: Object.fromEntries(Object.entries(data.manifest.options ?? {}).map(([k, o]) => [k, o.values])),
    variants,
  };
}

/** A player a bot seat may name; `recommended` is the Home screen default. */
export interface SeatPlayer {
  readonly id: string;
  readonly faction: string;
  readonly description: string;
  readonly recommended?: boolean;
}

/**
 * Bot seat players (audit Plan 2 S1). The app entry passes the cli implementation (`cli/seat.ts`);
 * without it a session cannot name a seat.
 */
export interface SeatBots {
  /** Checked seats; throws RangeError for an unknown player, faction or a full-state control. */
  check(seats: Readonly<Record<string, unknown>>): Readonly<Record<string, string>>;
  players(): readonly SeatPlayer[];
  toAct(engine: Engine, ruleset: Ruleset, state: GameState, seats: Readonly<Record<string, string>>): string | null;
  /** A human State decides a joint phase whose PKK part a bot adds. */
  extendsState(engine: Engine, ruleset: Ruleset, state: GameState, seats: Readonly<Record<string, string>>): boolean;
  /** The joint command from a bot State part and a human PKK command; throws RangeError for another command. */
  join(phase: string, statePart: JsonObject, human: AnyCommand): AnyCommand;
  step(engine: Engine, ruleset: Ruleset, state: GameState, seats: Readonly<Record<string, string>>, partial: JsonObject | null): { readonly command: AnyCommand | null; readonly partial: JsonObject | null; readonly options: readonly JsonObject[] | null; readonly records: readonly unknown[] };
}

/** One experiment run in a list (audit Plan 3 A5). */
export interface ExperimentSummary {
  readonly id: string;
  readonly stage: string;
  readonly description: string;
  /** Run state from status.json: running, complete or aborted. */
  readonly state: string;
  readonly scheduled: number;
  readonly hasReport: boolean;
}

export interface ExperimentGameRow {
  readonly gameId: string;
  readonly condition: string;
  readonly state: string;
  readonly pkk: string;
  readonly seed: number;
  readonly status: string;
  readonly winner: string | null;
  readonly commands: number;
  /** In the report's review selection (closest, largest, random, failures). */
  readonly review: boolean;
}

export interface ExperimentDetail extends ExperimentSummary {
  /** The latest analysis report (Markdown), or null before `experiment analyze`. */
  readonly report: string | null;
  readonly games: readonly ExperimentGameRow[];
}

/** What a session needs to replay one recorded game. */
export interface ExperimentGame {
  readonly packageFiles: Record<string, unknown>;
  readonly scenario: string;
  readonly options: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly startHash: string;
  readonly steps: readonly { readonly command: AnyCommand; readonly hash: string }[];
}

/**
 * Experiment run reader (audit Plan 3 A5). The app entry passes the cli implementation
 * (`cli/experiment-viewer.ts`). Each method throws RangeError for an unknown run or game.
 */
export interface ExperimentRuns {
  list(): readonly ExperimentSummary[];
  detail(id: string): ExperimentDetail;
  game(id: string, gameId: string): ExperimentGame;
}

/** Bot player ID per faction of a session row; {} for hotseat play. */
const seatsOf = (row: SessionRow): Readonly<Record<string, string>> => JSON.parse(row.seats) as Record<string, string>;

export class SessionService {
  private readonly engine = createEngine(coinHandlers);
  private readonly bots: SeatBots | null;
  private readonly runs: ExperimentRuns | null;
  /** Bot State choice already visible to the human PKK at this branch and board. */
  private readonly partials = new Map<string, { readonly at: string; readonly phase: string; readonly statePart: JsonObject; readonly records: readonly unknown[] }>();
  private readonly rulesets = new Map<string, { ruleset: Ruleset; data: PackageData }>();
  private readonly checked = new Set<string>();
  readonly db: Db;
  readonly packagesRoot: string;

  constructor(db: Db, packagesRoot: string, bots: SeatBots | null = null, experiments: ExperimentRuns | null = null) {
    this.db = db;
    this.packagesRoot = packagesRoot;
    this.bots = bots;
    this.runs = experiments;
  }

  /** Experiment runs the server can show; empty when it has no reader (audit Plan 3 A5). */
  experiments(): readonly ExperimentSummary[] {
    return this.runs?.list() ?? [];
  }

  /** One run: its latest report and its games. */
  experiment(id: string): ExperimentDetail {
    if (this.runs === null) throw new ServiceError(404, NO_RUN);
    try {
      return this.runs.detail(id);
    } catch (e) {
      if (e instanceof RangeError) throw new ServiceError(404, NO_RUN, e.message);
      throw e;
    }
  }

  /**
   * Open one experiment game as a new hotseat session at a decision (audit Plan 3 A5): replay its
   * first `decisions` recorded commands (null: all) from the captured package and commit them. A
   * run made with other rules code can diverge: the session then stops before the first command
   * whose replay differs from its recorded hash, and `divergedAt` names that command.
   */
  openExperimentGame(id: string, gameId: string, decisions: number | null): { sessionId: string; applied: number; total: number; divergedAt: number | null } {
    if (this.runs === null) throw new ServiceError(404, NO_RUN);
    let game: ExperimentGame;
    try {
      game = this.runs.game(id, gameId);
    } catch (e) {
      if (e instanceof RangeError) throw new ServiceError(404, NO_RUN, e.message);
      throw e;
    }
    const total = game.steps.length;
    if (decisions !== null && (!Number.isSafeInteger(decisions) || decisions < 0 || decisions > total)) throw new ServiceError(400, `The decision number is not valid. Enter a number from 0 to ${String(total)}.`);
    const loaded = loadPackage({ files: game.packageFiles, issues: [] });
    if (!loaded.ok) throw new ServiceError(422, "The game data of this experiment has errors, so the game cannot open. Select another experiment.", loaded.issues);
    const wanted = game.steps.slice(0, decisions ?? total);
    const ruleset = withSessionOptions(loaded.ruleset, game.scenario, game.options);
    const diff = replaySteps(this.engine, ruleset, game.scenario, game.seed, game.startHash, wanted.map((x, i) => ({ id: String(i + 1), commands: [x.command], hashAfter: x.hash })));
    if (diff?.id === "start") throw new ServiceError(409, "This game cannot open. The rules in the app changed after it was played, so its starting position is now different. Run the experiment again.");
    const divergedAt = diff === null ? null : Number(diff.id);
    const { sessionId } = this.startSession(loaded, { scenarioId: game.scenario, seed: game.seed, name: `${id} ${gameId}`, options: game.options });
    const valid = divergedAt === null ? wanted : wanted.slice(0, divergedAt - 1);
    for (const x of valid) {
      const head = this.head(sessionId);
      this.commitCommand(sessionId, x.command, head.actionId, head.stateHash);
    }
    return { sessionId, applied: valid.length, total, divergedAt };
  }

  /** Players a bot seat may name; empty when the server has no bots. */
  seatPlayers(): readonly SeatPlayer[] {
    return this.bots?.players() ?? [];
  }

  /** Package folders `<root>/<packageId>/<version>/` with their validation result. */
  listPackages(): PackageSummary[] {
    const out: PackageSummary[] = [];
    for (const id of readdirSync(this.packagesRoot).sort()) {
      const idDir = join(this.packagesRoot, id);
      if (id.startsWith("_") || !statSync(idDir).isDirectory()) continue;
      for (const version of readdirSync(idDir).sort()) {
        const dir = join(idDir, version);
        if (statSync(dir).isDirectory()) out.push(this.validate(dir));
      }
    }
    return out;
  }

  validate(dir: string): PackageSummary {
    const raw = readPackageDir(dir);
    const result = loadPackage(raw);
    if (!result.ok) return { dir, packageId: null, version: null, title: null, hash: null, ok: false, issues: result.issues, scenarios: [], assumptions: [], options: {}, variants: [] };
    return summarize(result.data, dir, result);
  }

  /**
   * Start a session: store the package content, run `start`, commit the setup action. With
   * `variant`, the content is the package with that saved variant applied (audit Plan 4 V2).
   */
  createSession(input: { dir: string; scenarioId: string; seed: number; name: string; options?: Readonly<Record<string, string | number>>; seats?: Readonly<Record<string, unknown>>; variant?: string }): { sessionId: string; head: Head } {
    const base = loadPackage(readPackageDir(input.dir));
    if (input.variant === undefined || !base.ok) return this.startSession(base, input);
    const read = readVariant(input.dir, input.variant);
    if ("issues" in read) throw new ServiceError(404, unreadable(input.variant), read.issues);
    const loaded = resolveVariant(base, input.variant, read.data);
    if (!loaded.ok) throw new ServiceError(422, `The variant "${input.variant}" has errors. Open it in the setup editor and correct them.`, loaded.issues);
    const changes = Object.values(loaded.data.scenarios)[0]?.id;
    if (changes !== input.scenarioId) throw new ServiceError(400, `The variant "${input.variant}" is for another scenario. Select its scenario, or select another variant.`);
    return this.startSession(loaded, input);
  }

  /**
   * Check one overlay for the setup editor (audit Plan 4 V2). Its source is exactly one of: the
   * overlay itself, YAML text (import) or the name of a saved variant (open).
   */
  checkVariant(input: { dir: string; name?: string; overlay?: unknown; text?: string }): VariantCheck {
    const sources = [input.name, input.overlay, input.text].filter((x) => x !== undefined).length;
    if (sources !== 1) throw badRequest("Give exactly one of name, overlay and text.");
    const base = loadPackage(readPackageDir(input.dir));
    if (!base.ok) throw new ServiceError(422, BAD_DATA, base.issues);
    const name = input.name ?? "draft";
    if (input.text !== undefined) {
      const parsed = parseYaml(input.text);
      if ("message" in parsed) throw new ServiceError(400, `The file is not valid YAML.${parsed.line === null ? "" : ` The first error is at line ${String(parsed.line)}.`} Correct the file, then import it again.`, parsed.message);
      return checkVariant(base, name, parsed.data);
    }
    if (input.name !== undefined) {
      const read = readVariant(input.dir, input.name);
      if ("issues" in read) throw new ServiceError(404, unreadable(input.name), read.issues);
      return checkVariant(base, name, read.data);
    }
    return checkVariant(base, name, input.overlay);
  }

  /**
   * Save an overlay as `variants/<name>.yaml` of a package under the packages root (audit Plan 4 V2).
   * `base` becomes the package hash. Refuses errors, and an existing name unless `replace`.
   */
  saveVariant(input: { dir: string; name: string; overlay: unknown; replace: boolean }): VariantSummary {
    if (!VARIANT_NAME.test(input.name)) throw new ServiceError(400, "The variant name is not valid. Start with a lowercase letter or digit. Use at most 64 lowercase letters, digits and hyphens.");
    const dir = resolve(input.dir);
    const inside = relative(realpathSync(this.packagesRoot), existsSync(dir) ? realpathSync(dir) : dir);
    if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw new ServiceError(403, "The app cannot save a variant in that folder. Select a game package on Home, then save again.");
    const base = loadPackage(readPackageDir(dir));
    if (!base.ok) throw new ServiceError(422, BAD_DATA, base.issues);
    const overlay = typeof input.overlay === "object" && input.overlay !== null && !Array.isArray(input.overlay) ? { ...input.overlay, base: base.hash } : input.overlay;
    const parsed = parsePackageFile("variant", overlay);
    if (!parsed.ok) throw new ServiceError(422, `The setup of "${input.name}" is not complete or not valid. Correct the errors in the list, then save again.`, parsed.issues);
    const result = resolveVariant(base, input.name, parsed.value);
    if (!result.ok) throw new ServiceError(422, `The variant "${input.name}" has errors. Correct the errors in the list, then save again.`, result.issues);
    if (!writeVariant(dir, input.name, editorYaml(input.name, parsed.value), input.replace)) throw new ServiceError(409, `A variant with the name "${input.name}" exists. Replace it or choose another name.`);
    return variantSummary(input.name, result);
  }

  private startSession(loaded: LoadResult, input: { scenarioId: string; seed: number; name: string; options?: Readonly<Record<string, string | number>>; seats?: Readonly<Record<string, unknown>> }): { sessionId: string; head: Head } {
    if (!loaded.ok) throw new ServiceError(422, BAD_DATA, loaded.issues);
    const scenario = loaded.ruleset.scenarios[input.scenarioId];
    if (scenario === undefined) throw new ServiceError(404, "This scenario is not in the game data. Select another scenario.", input.scenarioId);
    if (scenario.blockedBy.length > 0) throw new ServiceError(422, "This scenario is not ready to play. Select another scenario.", scenario.blockedBy);
    if (!Number.isSafeInteger(input.seed) || input.seed < 0) throw new ServiceError(400, "The seed must be a whole number of 0 or more. Enter another seed.");
    const declared = loaded.data.manifest.options ?? {};
    for (const [key, value] of Object.entries(input.options ?? {})) {
      // A Home screen pick arrives as text, so compare as text.
      if (!(declared[key]?.values.map(String).includes(String(value)) ?? false)) throw new ServiceError(400, "A game option has a value that this game does not permit. Select the option again.", { [key]: value });
    }
    let seats: Readonly<Record<string, string>> = {};
    if (input.seats !== undefined && Object.keys(input.seats).length > 0) {
      if (this.bots === null) throw new ServiceError(400, "This server has no bot players. Select a human player for each side.");
      try {
        seats = this.bots.check(input.seats);
      } catch (e) {
        throw new ServiceError(400, "The selected bot cannot play that side. Select another player for the side.", e instanceof Error ? e.message : String(e));
      }
    }
    backupStore(this.db);
    const m = loaded.data.manifest;
    savePackageVersion(this.db, {
      packageHash: loaded.hash, packageId: m.packageId, version: m.version, rulesetVersion: m.rulesetVersion, schemaVersion: m.schemaVersion,
      parentVersion: m.parent?.version ?? null, changeDescription: m.changeDescription, content: canonicalJson(packageContent(loaded.data)), appVersion: APP_VERSION,
    });
    this.rulesets.set(loaded.hash, { ruleset: loaded.ruleset, data: loaded.data });
    const options = input.options ?? scenario.options;
    const ruleset = withSessionOptions(loaded.ruleset, input.scenarioId, options);
    const start = this.engine.start(ruleset, input.scenarioId, input.seed);
    const turn = start.state.turn;
    const created = createSession(
      this.db,
      {
        name: input.name, packageHash: loaded.hash, scenarioId: input.scenarioId, seed: input.seed, options,
        appVersion: APP_VERSION, codeFingerprint: codeFingerprint(), modules: m.modules, excludedCards: scenario.excludedCards, seats,
      },
      {
        faction: null, cardId: null, campaign: turn.campaign, propagandaRound: turn.propagandaRound, cardIndex: turn.cardIndex, phase: turn.phase, box: null,
        summary: `Setup ${input.scenarioId}, seed ${String(input.seed)}`, stateAfter: this.stateInput(ruleset, start.state, start.stateHash),
        status: "committed", commands: [], entries: start.logEntries.map((e) => ({ ...e, text: entryText(e) })),
      },
    );
    this.checked.add(created.sessionId);
    return { sessionId: created.sessionId, head: this.head(created.sessionId) };
  }

  listSessions(): SessionRow[] {
    return this.db.prepare("SELECT * FROM sessions ORDER BY updated_at DESC, rowid DESC").all() as SessionRow[];
  }

  clearGameLog(sessionId: string): number {
    return clearSessionLog(this.db, sessionId);
  }

  deleteGame(sessionId: string): boolean {
    const result = deleteSavedSession(this.db, sessionId);
    if (result === "referenced") throw new ServiceError(409, "The app cannot delete this game. A regression case needs it for a replay. Keep the game.");
    this.checked.delete(sessionId);
    this.partials.delete(sessionId);
    return result === "deleted";
  }

  session(sessionId: string): { session: SessionRow; head: Head; ruleset: Ruleset; data: PackageData } {
    const row = getSession(this.db, sessionId);
    if (row === null) throw new ServiceError(404, NO_GAME, sessionId);
    const rules = this.rules(row.package_hash);
    const ruleset = withSessionOptions(rules.ruleset, row.scenario_id, JSON.parse(row.options) as Record<string, string | number>);
    const { data } = rules;
    if (!this.checked.has(sessionId)) {
      // A package stored before the switch rows (P3c-01) would play with every switch gate closed.
      let incompatible = lacksSwitches(ruleset);
      if (!incompatible && row.code_fingerprint !== codeFingerprint()) {
        try {
          incompatible = this.replayCheck(row, ruleset) !== null;
        } catch {
          // An unreadable history cannot establish that the current engine is compatible.
          incompatible = true;
        }
      }
      if (incompatible) {
        this.db.prepare("UPDATE sessions SET status = 'readOnly' WHERE session_id = ?").run(sessionId);
      }
      this.checked.add(sessionId);
    }
    return { session: getSession(this.db, sessionId) ?? row, head: this.head(sessionId), ruleset, data };
  }

  /** Replay the actions on the path to the session head; returns the first differing action ID or null (DEC-19). */
  replayCheck(row: SessionRow, ruleset: Ruleset): string | null {
    const { startHash, steps } = storedSteps(this.db, row.head_action_id ?? "");
    return replaySteps(this.engine, ruleset, row.scenario_id, row.seed, startHash, steps)?.id ?? null;
  }

  validateCommand(sessionId: string, command: AnyCommand): CommandValidation {
    const { head, ruleset } = this.session(sessionId);
    const result = this.engine.validate(ruleset, head.state, command);
    const options = rallyOptions(ruleset, head.state, command);
    const withOptions = options === null ? result : { ...result, rallyOptions: options };
    const position = rallyAgitationPosition(ruleset, head.state, command);
    if (position === null) return withOptions;
    const { state, locations } = position;
    return { ...withOptions, rallyAgitation: Object.fromEntries(locations.map(id => [
      id, agitationControls(ruleset, state, id, canAgitate(ruleset, state, id, { rally: true })),
    ])) };
  }

  /**
   * Apply a command and commit it as one action. `headActionId` must be the current head:
   * a stale writer (a second tab) is rejected (11 P2-11 risk).
   */
  submit(sessionId: string, command: AnyCommand, headActionId: string, headStateHash?: string, reviewBranchId?: string): CommandResult {
    // A seated bot owns its decisions; a human may only add the PKK part to a bot State part it was shown.
    const { session, head, ruleset } = this.session(sessionId);
    this.checkReviewBranch(session, reviewBranchId);
    const seats = seatsOf(session);
    if (this.bots === null || Object.keys(seats).length === 0) return this.commitCommand(sessionId, command, headActionId, headStateHash);
    const shown = this.partials.get(sessionId);
    if (shown?.at !== `${session.current_branch_id}:${head.actionId}:${head.stateHash}`) {
      const bot = this.bots.toAct(this.engine, ruleset, head.state, seats);
      if (bot !== null) throw new ServiceError(409, `${factionName(bot, true)} bot acts now. Wait for its action, then choose yours.`);
      if (this.bots.extendsState(this.engine, ruleset, head.state, seats)) throw new ServiceError(409, "The PKK bot must add its part to this step. Reload the page, then submit the State part again.");
      return this.commitCommand(sessionId, command, headActionId, headStateHash);
    }
    // The bot State part is kept as chosen: only the human PKK answers are taken from the command.
    let joined: AnyCommand;
    try {
      joined = this.bots.join(shown.phase, shown.statePart, command);
    } catch (e) {
      if (e instanceof RangeError) throw new ServiceError(409, "The State bot already chose its part of this step. Add only the PKK part, or continue without one.", e.message);
      throw e;
    }
    const result = this.commitCommand(sessionId, joined, headActionId, headStateHash, reviewBranchId !== undefined && Object.keys(seats).length === 1 ? "state" : null);
    saveBotDecisions(this.db, result.actionId, shown.records.map((r) => ({ ...(r as object), humanJoined: true })));
    this.partials.delete(sessionId);
    return result;
  }

  /** Apply a command and commit it as one action (no seat check). */
  private commitCommand(sessionId: string, command: AnyCommand, headActionId: string, headStateHash?: string, reviewFaction: string | null = null): CommandResult {
    const { session, head, ruleset, data } = this.session(sessionId);
    if (session.status === "readOnly") throw new ServiceError(409, READ_ONLY);
    this.checkHead(head, headActionId, headStateHash);
    const captured: ResolutionStep[] = [];
    const result = this.engine.apply(ruleset, head.state, command, reviewFaction === null ? undefined : step => { captured.push(step); });
    if (!result.ok) throw new ServiceError(422, result.validation.violations.map((v) => v.message).join(" "), result.validation);
    const t = result.transition;
    const turn = head.state.turn;
    const faction = typeof command["faction"] === "string" ? command["faction"] : null;
    const write = head.state.pending?.resume?.kind === "operation" ? (input: Parameters<typeof commitAction>[1]) => continueAction(this.db, head.actionId, input) : (input: Parameters<typeof commitAction>[1]) => commitAction(this.db, input);
    const commit = write({
      sessionId, kind: KIND[command.type] ?? "advance", faction, cardId: head.state.deck.currentCard, campaign: turn.campaign, propagandaRound: turn.propagandaRound,
      cardIndex: turn.cardIndex, phase: turn.phase, box: typeof command["box"] === "string" ? command["box"] : command.type === "ChooseEvent" ? "event" : command.type === "Pass" ? "pass" : command.type === "DeclareCeasefire" ? "limitedOp" : null,
      summary: `${command.type}${faction === null ? "" : ` by ${faction}`}`, stateHashBefore: head.stateHash, stateAfter: this.stateInput(ruleset, t.state, t.stateHash),
      status: t.state.pending?.resume?.kind === "operation" ? "pending" : "committed", commands: [{ type: command.type, payload: command, validation: result.validation, rngBefore: head.state.rng }],
      entries: t.logEntries.map((e) => ({ ...e, text: entryText(e) })),
    });
    for (const e of t.logEntries.filter((x) => x.kind === "RoundMetrics")) {
      saveMetrics(this.db, { sessionId, branchId: session.current_branch_id, round: Number(e.data["round"]), actionId: commit.actionId, data: e.data });
    }
    if (t.state.ended !== null) this.db.prepare("UPDATE sessions SET status = 'ended', result = ? WHERE session_id = ?").run(JSON.stringify(t.state.ended), sessionId);
    const entries = listEntries(this.db, commit.actionId);
    const committed = { actionId: commit.actionId, head: this.head(sessionId), entries };
    if (reviewFaction === null) return committed;
    const confirmation = { branchId: session.current_branch_id, stateHash: t.stateHash };
    try {
      const byId = new Map(entries.map(row => [row.entry_id, row]));
      const rows = new Map(t.logEntries.flatMap((e, i) => {
        const row = byId.get(commit.entryIds[i] ?? "");
        return row === undefined ? [] : [[e, row] as const];
      }));
      return { ...committed, review: { ...confirmation, steps: reviewSteps(ruleset, data, command, reviewFaction, captured, rows) } };
    } catch (error) {
      console.error("Could not prepare the committed bot review", error);
      return { ...committed, review: confirmation };
    }
  }

  /** True when the human State's part of the open joint phase goes to the PKK bot (`botStep` with `partial`). */
  botExtends(sessionId: string): boolean {
    const { session, head, ruleset } = this.session(sessionId);
    const seats = seatsOf(session);
    return this.bots !== null && session.status !== "readOnly" && this.bots.extendsState(this.engine, ruleset, head.state, seats);
  }

  /** The faction whose bot acts at the head, or null (a human acts, no seat, or the session cannot move). */
  botToAct(sessionId: string): string | null {
    const { session, head, ruleset } = this.session(sessionId);
    const seats = seatsOf(session);
    // The bot may act wherever a human may (submit refuses only read-only sessions; an abandoned one resumes).
    if (this.bots === null || session.status === "readOnly" || Object.keys(seats).length === 0) return null;
    return this.bots.toAct(this.engine, ruleset, head.state, seats);
  }

  /**
   * Let the seated bot act at the head (audit Plan 2 S1) and commit its command with its decision
   * records. `partial`: a human State part of Redeploy or Legal Politics for the PKK bot to extend.
   * When the bot State part needs a human PKK answer, nothing is committed and `partial` returns.
   */
  botStep(sessionId: string, headActionId: string, headStateHash: string | undefined, partial: JsonObject | null, reviewBranchId?: string): { actionId: string | null; partial: JsonObject | null; options: readonly JsonObject[] | null; records: readonly unknown[]; review?: BotReview } {
    const { session, head, ruleset } = this.session(sessionId);
    if (session.status === "readOnly") throw new ServiceError(409, READ_ONLY);
    this.checkReviewBranch(session, reviewBranchId);
    this.checkHead(head, headActionId, headStateHash);
    const seats = seatsOf(session);
    if (this.bots === null || Object.keys(seats).length === 0) throw new ServiceError(409, "No bot plays in this game. Reload the page, then choose the action yourself.");
    let step;
    try {
      step = this.bots.step(this.engine, ruleset, head.state, seats, partial);
    } catch (e) {
      if (e instanceof RangeError) throw new ServiceError(409, "The bot has no decision to make now. Reload the page to see the current position.", e.message);
      console.error("The bot failed", e);
      throw new ServiceError(500, "The bot could not choose an action, and the game did not change. Select Retry. If the message returns, report it with a note.", e instanceof Error ? e.message : String(e));
    }
    if (step.command === null) {
      const phase = ruleset.sequence.propagandaPhases[head.state.turn.step] ?? "";
      this.partials.set(sessionId, { at: `${session.current_branch_id}:${head.actionId}:${head.stateHash}`, phase, statePart: step.partial ?? {}, records: step.records });
      return { actionId: null, partial: step.partial, options: step.options, records: step.records };
    }
    const reviewFaction = reviewBranchId !== undefined && Object.keys(seats).length === 1 ? Object.keys(seats)[0] ?? null : null;
    const committed = this.commitCommand(sessionId, step.command, head.actionId, head.stateHash, reviewFaction);
    saveBotDecisions(this.db, committed.actionId, step.records);
    return { actionId: committed.actionId, partial: null, options: null, records: step.records, ...(committed.review === undefined ? {} : { review: committed.review }) };
  }

  /**
   * Legal choices for the acting faction (05 s1 item 2, s4.2): every box with its reason when closed,
   * every Op and SA with OK or the first violation (T-UI-03), and the plan form metadata.
   */
  legalChoices(sessionId: string): JsonValue {
    const { head, ruleset } = this.session(sessionId);
    const resume = head.state.pending?.resume;
    const state = operationState(head.state);
    const faction = activeFaction(state);
    if (faction === null) {
      const advance = this.engine.validate(ruleset, state, { type: "Advance" });
      return { faction: null, phase: state.turn.phase, advance: advance.ok, violations: advance.violations.map((v) => ({ ...v })), forms: formsFor(ruleset, state) } as unknown as JsonValue;
    }
    const open = resume === undefined ? legalBoxes(ruleset, state, faction) : [resume.box];
    // What each box leaves open to the other faction and who is First Eligible next card (05 s2.3, s2.4).
    const first = faction === state.initiative.firstEligible;
    const other = first ? state.initiative.secondEligible : state.initiative.firstEligible;
    const boxes = ruleset.sequence.boxes.map((box) => ({
      box,
      allowed: open.includes(box),
      reason: open.includes(box) ? null : resume === undefined ? (sequenceViolations(ruleset, state, faction, box)[0]?.message ?? null) : `${actionName(resume.op)} already uses the ${boxName(resume.box)} box and is not complete. ${cite("2.3")}: a faction chooses one box per card. Complete this Operation first.`,
      otherMay: first && other !== null ? responderBoxes(ruleset, box) : null,
      nextFirst: first ? (ruleset.sequence.swapAfter.includes(box) ? other : faction) : null,
    }));
    const ops = legalOps(ruleset, state, faction, Number.MAX_SAFE_INTEGER).map((c) => (c["plan"] as { op: string; locations: string[] }));
    const actions = formsFor(ruleset, state)
      .filter((f) => actionHandlers[f.id]?.faction === faction && (resume === undefined || f.id === resume.op))
      .map((form) => {
        const handler = actionHandlers[form.id];
        const where = ops.filter((p) => p.op === form.id).map((p) => p.locations[0] ?? "");
        if (handler?.kind === "sa") return { ...form, kind: "sa", ok: true, reason: null, locations: [] };
        return { ...form, kind: "op", ok: where.length > 0, reason: where.length > 0 ? null : whyNoLocation(ruleset, state, faction, form.id), locations: [...new Set(where)] };
      });
    // Every form, for an Event's free action of either faction (05 s5 item 4).
    return { faction, phase: state.turn.phase, first, other, placed: state.initiative.boxes, boxes, actions, forms: formsFor(ruleset, state) } as unknown as JsonValue;
  }

  history(sessionId: string): { action: ActionRow; entries: HistoryEntry[]; notes: number; bot: unknown[] }[] {
    const { session, ruleset, data } = this.session(sessionId);
    const notes = listAnnotations(this.db, sessionId);
    return branchHistory(this.db, session.current_branch_id).map((action) => ({ action, entries: enrichEntries(ruleset, data, listEntries(this.db, action.action_id)), notes: notes.filter((n) => n.action_id === action.action_id).length, bot: botDecisionsOf(this.db, action.action_id) }));
  }

  /** A state's board view in a session's rules (08 s2 state viewer). */
  stateView(sessionId: string, hash: string): BoardView {
    const { ruleset, data } = this.session(sessionId);
    return boardView(ruleset, data, this.state(hash).state);
  }

  state(hash: string): { state: GameState; derived: unknown } {
    const stored = loadState(this.db, hash);
    if (stored === null) throw new ServiceError(404, "This game position is not saved. Reload the page and select another action.", hash);
    return { state: JSON.parse(stored.content) as GameState, derived: JSON.parse(stored.derived) as unknown };
  }

  categories(): CategoryRow[] {
    return listCategories(this.db);
  }

  annotations(sessionId: string): AnnotationRow[] {
    this.session(sessionId);
    return listAnnotations(this.db, sessionId);
  }

  /** The printed rule or card text behind a log line, by the key of its `PrintedRef`. */
  ruleLookup(sessionId: string, key: string): PrintedRule {
    const found = printedRule(this.session(sessionId).ruleset, key);
    if (found === null) throw new ServiceError(404, "The rulebook has no text for this line. Open Rules from Home to search it.", key);
    return found;
  }

  /** Research source of each rule ref in `entries` that cites a research section (07 s4.2 `rule_sources`). */
  private ruleSources(data: PackageData, entries: readonly { readonly ruleRef: string | null }[]): Record<string, string> {
    const index = ruleIndexOf(data.rules);
    const out: Record<string, string> = {};
    for (const e of entries) {
      const source = e.ruleRef === null ? undefined : ruleSource(lookupRule(index, e.ruleRef));
      if (e.ruleRef !== null && source !== undefined) out[e.ruleRef] = source;
    }
    return out;
  }

  /** Save a note with its auto context (07 s4). Never changes game state (T-ANN-04). */
  annotate(sessionId: string, input: { anchor: Anchor; actionId: string | null; text: string; categoryIds: readonly string[]; focus: UiFocus; proposed?: AnyCommand }): string {
    const { session, head, ruleset, data } = this.session(sessionId);
    if (input.text.trim() === "") throw new ServiceError(400, "The note has no text. Enter the text, then save the note.");
    const view = (state: GameState, stateHash: string) => ({ state, stateHash, derived: derive(ruleset, state) });
    let action = null;
    if (input.actionId !== null) {
      const row = branchHistory(this.db, session.current_branch_id).find((a) => a.action_id === input.actionId);
      if (row === undefined) throw new ServiceError(404, NO_ACTION, input.actionId);
      const before = row.state_hash_before === null ? null : this.state(row.state_hash_before);
      const after = this.state(row.state_hash_after);
      const [cmd] = listCommands(this.db, row.action_id);
      const command = cmd === undefined ? { type: "Setup" } : (JSON.parse(cmd.payload) as AnyCommand);
      const entries = logEntriesOf(this.db, row.action_id);
      action = {
        actionId: row.action_id, kind: row.kind, command, entries, validation: cmd === undefined ? { ok: true, violations: [], warnings: [], preview: { effects: [] } } : (JSON.parse(cmd.validation) as ValidationResult),
        before: before === null || row.state_hash_before === null ? null : view(before.state, row.state_hash_before), after: view(after.state, row.state_hash_after),
      };
    } else if (input.proposed !== undefined) {
      action = { actionId: null, kind: null, command: input.proposed, validation: this.engine.validate(ruleset, head.state, input.proposed), entries: [], before: null, after: null };
    }
    const card = head.state.deck.currentCard === null ? null : (ruleset.cards[head.state.deck.currentCard]?.title ?? null);
    const context = buildContext({
      ruleset, packageId: data.manifest.packageId, packageVersion: data.manifest.version, sessionId, branchId: session.current_branch_id, appVersion: APP_VERSION,
      head: view(head.state, head.stateHash), lastActionId: head.actionId, activeFaction: activeFaction(head.state), currentCardTitle: card, focus: input.focus,
      action, legalChoices: input.anchor === "proposed" || input.anchor === "decision" ? this.legalChoices(sessionId) : null, ruleSources: this.ruleSources(data, action?.entries ?? []),
    });
    const stateHash = action?.after?.stateHash ?? head.stateHash;
    return saveAnnotation(this.db, { sessionId, branchId: session.current_branch_id, anchor: input.anchor, actionId: input.actionId, stateHash, decisionId: null, context, categoryIds: input.categoryIds, text: input.text });
  }

  /** End a session (08 s1 item 2): optional debrief note (one per session), then status ended or abandoned. */
  endSession(sessionId: string, debrief: string | null): { debriefId: string | null } {
    const { session, head } = this.session(sessionId);
    const debriefId = debrief === null || debrief.trim() === "" ? null : this.annotate(sessionId, { anchor: "debrief", actionId: null, text: debrief, categoryIds: [], focus: { panel: "board", selectedSpace: null, selectedPieces: [], hoveredActionId: null } });
    if (session.status === "active") this.db.prepare("UPDATE sessions SET status = ? WHERE session_id = ?").run(head.state.ended === null ? "abandoned" : "ended", sessionId);
    return { debriefId };
  }

  /** Undo the head action (06 s6). `headActionId` guards against a stale tab. */
  undo(sessionId: string, headActionId: string, headStateHash?: string): UndoResult & { readonly state: Head } {
    const { session, head } = this.session(sessionId);
    if (session.status === "readOnly") throw new ServiceError(409, READ_ONLY);
    this.checkHead(head, headActionId, headStateHash);
    try {
      const result = undoLast(this.db, sessionId, session.current_branch_id);
      return { ...result, state: this.head(sessionId) };
    } catch (e) {
      if (e instanceof RangeError) throw new ServiceError(409, "There is no action to undo.", e.message);
      throw e;
    }
  }

  /** Branch from a past action (11 P4-04): play goes on from that action's state. `headActionId` guards against a stale tab. */
  branch(sessionId: string, actionId: string, headActionId: string, headStateHash?: string): { branchId: string; head: Head } {
    const { session, head } = this.session(sessionId);
    if (session.status === "readOnly") throw new ServiceError(409, READ_ONLY);
    this.checkHead(head, headActionId, headStateHash);
    const action = getAction(this.db, actionId);
    if (action?.session_id !== sessionId) throw new ServiceError(404, NO_ACTION, actionId);
    const { ended, pending } = this.state(action.state_hash_after).state;
    // A pending action, or one undone while pending, would continue its Operation on the earlier branch.
    if (pending?.resume?.kind === "operation") throw new ServiceError(409, "This action is not complete, because its Operation still needs new locations. Select another action to branch from.");
    // The head is not a past action. A branch there keeps the head ID, so a stale tab's next command would join it.
    if (actionId === head.actionId) throw new ServiceError(409, "The game is already at this action. Continue to play, or select an earlier action to branch from.");
    const branchId = createBranch(this.db, { sessionId, actionId, result: ended === null ? null : JSON.stringify(ended) });
    return { branchId, head: this.head(sessionId) };
  }

  /** Bulk status from the review screen (07 s7). */
  setNoteStatus(annotationIds: readonly string[], status: NoteStatus): number {
    try {
      return setAnnotationStatus(this.db, annotationIds, status);
    } catch (e) {
      if (e instanceof RangeError) throw new ServiceError(404, "A selected note no longer exists. Reload the page and select the notes again.", e.message);
      throw e;
    }
  }

  /** Notes across sessions for the review screen (07 s7). */
  review(filter: ReviewFilter): ReviewRow[] {
    const list = this.listSessions();
    const sessions = new Map(list.map((s) => [s.session_id, s.name]));
    const hashes = new Map(list.map((s) => [s.session_id, s.package_hash]));
    const labels = new Map(this.categories().map((c) => [c.category_id, c.label]));
    // A note stays readable when this version of the app cannot read the data of its game.
    const ruleset = (id: string): Ruleset | null => { try { return this.rules(hashes.get(id) ?? "").ruleset; } catch { return null; } };
    const notes = filter.q === undefined ? [...sessions.keys()].flatMap((id) => listAnnotations(this.db, id)) : searchAnnotations(this.db, filter.q);
    const rows = notes.map((n) => reviewRow(n, sessions.get(n.session_id) ?? "Deleted game", ruleset(n.session_id), (id) => labels.get(id) ?? id));
    return filterRows(rows, filter);
  }

  private checkHead(head: Head, actionId: string, stateHash: string | undefined): void {
    const versionRequired = head.state.pending?.resume?.kind === "operation" || listCommands(this.db, head.actionId).length > 1;
    if (actionId !== head.actionId || (stateHash !== undefined && stateHash !== head.stateHash) || (versionRequired && stateHash === undefined)) throw new ServiceError(409, "This game changed in another tab or window. Reload the page before you act.", {head: head.actionId, stateHash: head.stateHash});
  }

  private checkReviewBranch(session: SessionRow, branchId: string | undefined): void {
    if (branchId !== undefined && branchId !== session.current_branch_id) throw new ServiceError(409, "This game changed to another branch in another tab or window. Reload the page before you act.");
  }

  private rules(hash: string): { ruleset: Ruleset; data: PackageData } {
    const cached = this.rulesets.get(hash);
    if (cached !== undefined) return cached;
    const content = loadPackageContent(this.db, hash);
    if (content === null) throw new ServiceError(500, "The game data of this saved game is missing, so the game cannot open. Return to Home and select another game.", hash);
    const loaded = loadPackage({ files: JSON.parse(content) as Record<string, unknown>, issues: [] });
    if (!loaded.ok) throw new ServiceError(500, "This version of the app cannot read the game data of this saved game. Return to Home and select another game.", loaded.issues);
    const entry = { ruleset: loaded.ruleset, data: loaded.data };
    this.rulesets.set(hash, entry);
    return entry;
  }

  private head(sessionId: string): Head {
    const row = getSession(this.db, sessionId);
    const actionId = row?.head_action_id ?? null;
    if (row === null) throw new ServiceError(404, NO_GAME, sessionId);
    if (actionId === null) throw new ServiceError(500, "This saved game has no saved position, so it cannot open. Return to Home and select another game.", sessionId);
    const action = this.db.prepare("SELECT state_hash_after FROM actions WHERE action_id = ?").get(actionId) as { state_hash_after: string };
    const { state } = this.state(action.state_hash_after);
    const rules = this.rules(row.package_hash);
    const ruleset = withSessionOptions(rules.ruleset, row.scenario_id, JSON.parse(row.options) as Record<string, string | number>);
    const { data } = rules;
    return { actionId, stateHash: action.state_hash_after, state, derived: derive(ruleset, state), view: boardView(ruleset, data, state) };
  }

  private stateInput(ruleset: Ruleset, state: GameState, hash: string): { hash: string; content: string; derived: unknown } {
    return { hash, content: canonicalJson(state), derived: derive(ruleset, state) };
  }
}
