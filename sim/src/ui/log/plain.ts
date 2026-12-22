// Plain-language log lines (UI clarity round R1): one short past-tense sentence per stored log
// entry, with display names, the cause when known and before -> after for tracks. Rule and
// assumption references never reach the screen: `rule` names the printed rule and `note` the test rule. Built at display time
// from the stored `kind` and `data`, so older sessions read the same way.
import type { BoardView, HistoryEntry, ValidationResult } from "../api.ts";
import { counted, placeText, words } from "../common/names.ts";
import { guideOf } from "../propaganda/phases.ts";

export interface PlainLine {
  readonly id: string;
  readonly text: string;
  /** The printed rule or card behind the line, for the tooltip and the Rule button, or null. */
  readonly rule: HistoryEntry["rule"];
  /** Says that the rule is a test rule, in plain words, or null. */
  readonly note: string | null;
}

/** Bookkeeping kinds: History shows them, the Last action box does not (R1.7). */
const BOOKKEEPING = new Set(["PhaseStarted", "PhaseEnded", "ValidationPassed", "DecisionOpened", "DecisionAnswered", "RoundMetrics", "StopRuleFlag"]);

type Data = Readonly<Record<string, unknown>>;

function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : "";
}

function num(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

/** Names from the board view, with the words fallback for IDs it does not know. */
function namer(view: BoardView) {
  const faction = (id: unknown): string => view.factions.find((f) => f.id === id)?.name ?? (id === null || id === undefined ? "no one" : words(str(id)));
  const space = (id: unknown): string => view.spaces.find((s) => s.id === id)?.name ?? words(str(id));
  const track = (id: unknown): string => view.status.tracks.find((t) => t.id === id)?.display ?? words(str(id));
  const owner = (piece: unknown): string | null => {
    const f = view.forces.find((p) => p.piece === piece)?.faction;
    return f === undefined ? null : faction(f);
  };
  const middle = (view.supportLevels.length - 1) / 2;
  const level = (n: unknown): string => {
    const id = typeof n === "number" ? view.supportLevels[middle + n] : undefined;
    return id === undefined ? str(n) : words(id);
  };
  const label = (text: unknown): string => placeText(str(text), view.spaces);
  /** "the State" or "the PKK" inside a sentence. */
  const the = (id: unknown): string => `the ${faction(id)}`;
  return { faction, space, track, owner, level, label, the };
}

function causeText(cause: HistoryEntry["cause"]): string | null {
  if (cause === null || cause.kind === "reason") return null;
  if (cause.kind === "event" && cause.side === "Pivotal") return `Pivotal Event "${cause.title}"`;
  if (cause.kind === "event") return `Event "${cause.title}"${cause.side === "Always" ? ", Always line" : `, ${cause.side}`}`;
  if (cause.kind === "action") return cause.label;
  return `${guideOf(cause.id).title} phase`;
}

/** "Underground Guerrilla" style name for a piece on one face. */
function piece(n: number, id: unknown, face: unknown): string {
  const f = str(face);
  const text = counted(n, str(id));
  return f === "" || f === "default" ? text : text.replace(/^(\d+) /, `$1 ${words(f)} `);
}

function sentence(e: HistoryEntry, d: Data, view: BoardView, actor: string | null): string {
  const n = namer(view);
  const why = causeText(e.cause);
  const reason = e.cause?.kind === "reason" ? e.cause.text : null;
  const by = (text: string): string => (reason !== null ? `${text}. Reason: ${reason}.` : why === null ? `${text}.` : `${text} (${why}).`);
  const who = (pieceId: unknown): string => n.owner(pieceId) ?? actor ?? "";
  const lead = (subject: string, rest: string): string => (subject === "" ? rest.charAt(0).toUpperCase() + rest.slice(1) : `${subject} ${rest}`);
  switch (e.kind) {
    case "CardRevealed":
      return `${d["type"] === "propaganda" ? "Propaganda card" : "Card"} "${e.cardTitle ?? str(d["card"])}" revealed.`;
    case "ChoiceMade": {
      // Free-action choices carry no faction (coin/events.ts); the acting faction made them.
      const f = n.faction(d["faction"] ?? actor);
      if (d["box"] !== undefined) {
        const event = d["box"] === "event" && e.cardTitle !== null ? `: "${e.cardTitle}"${d["side"] === undefined ? "" : `, ${str(d["side"])}`}` : "";
        return `${f} chose ${words(str(d["box"]))}${event}.`;
      }
      if (d["choice"] !== undefined) return by(`${f} chose "${n.label(d["choice"])}"`);
      if (Array.isArray(d["spaces"])) return by(`${f} picked ${(d["spaces"] as unknown[]).map(n.space).join(", ") || "no spaces"}`);
      if (d["freeAction"] !== undefined) return by(`${f} planned a free ${words(str(d["freeAction"]).split(".").pop() ?? "")} in ${(Array.isArray(d["locations"]) ? (d["locations"] as unknown[]) : []).map(n.space).join(", ")}`);
      return by(`${f} made a choice`);
    }
    case "CostPaid": {
      const amount = num(d["amount"]);
      const where = d["location"] === null || d["location"] === undefined ? "" : ` in ${n.space(d["location"])}`;
      return `${n.faction(d["faction"])} spent ${String(amount)} Resource${amount === 1 ? "" : "s"}${why === null ? "" : ` for ${why}`}${where}`;
    }
    case "DieRolled":
      if (d["purpose"] === "attackResult") {
        const g = num(d["guerrillas"]);
        const troops = num(d["troops"]);
        const attrition = d["hit"] === true && troops > 0 ? ` ${counted(troops, "troops")} ${troops === 1 ? "was" : "were"} there, so this roll ${num(d["roll"]) <= troops ? "also removes one Guerrilla for each Troop lost" : "costs no Guerrillas"}.` : "";
        return `Attack in ${n.space(d["space"])}: rolled ${str(d["roll"])}. It needs ${String(g)} or less, the number of Guerrillas there. ${d["hit"] === true ? "Hit" : "Miss"}.${attrition}`;
      }
      if (d["success"] !== undefined) {
        const roll = num(d["result"]);
        const result = roll >= num(d["success"]) ? "The host moves one step toward Host" : roll <= num(d["backfire"]) ? "The host moves one step toward Hostile" : "No change";
        return `Host Pressure on ${n.space(d["target"])}: rolled ${String(roll)}. ${str(d["success"])} or more succeeds, ${str(d["backfire"])} or less backfires. ${result}.`;
      }
      if (d["picked"] !== undefined) return by(`${n.space(d["picked"])} picked at random (${str(d["purpose"])})`);
      // The purpose holds a space ID in "Attack in sirnak".
      return by(`Rolled ${str(d["result"] ?? d["roll"])} for ${n.label(d["purpose"])}`);
    case "ControlChanged":
      return `${n.space(d["space"])}: Control passed from ${n.faction(d["before"])} to ${n.faction(d["after"])}.${pieceCount(d, n)}`;
    case "EligibilityChanged":
      return `Next card: ${n.faction(d["firstEligible"])} is First Eligible, ${n.faction(d["secondEligible"])} is Second Eligible.`;
    case "PhaseStarted":
      return `${d["phase"] === "setup" ? "Setup" : `${guideOf(str(d["phase"])).title} phase`} started.`;
    case "PhaseEnded":
      return `${guideOf(str(d["phase"])).title} phase ended.`;
    case "ValidationPassed":
      return "The move was checked and is legal.";
    case "DecisionOpened": {
      if (Array.isArray(d["cards"])) return `${n.faction(d["faction"])} may play a Pivotal Event now: "${e.cardTitle ?? "Pivotal"}".`;
      return "Host Pressure changed which places are open. The player must choose new places for the Operation.";
    }
    case "DecisionAnswered":
      if (d["answer"] === "decline") return `${str(d["decisionId"]).endsWith("-pkk") ? "PKK" : "State"} declined to play a Pivotal Event on this card.`;
      return `New places chosen for the Operation${Array.isArray(d["locations"]) ? `: ${(d["locations"] as unknown[]).map(n.space).join(", ")}` : ""}.`;
    case "RoundMetrics": {
      const each = (key: string): string => view.factions.map((f) => `${f.name} ${str((d[key] as Data | undefined)?.[f.id]) || "0"}`).join(", ");
      return `Position after Propaganda round ${str(d["round"])}. Scores: ${each("scores")}. Harm: ${each("harm")}. Resources: ${each("resources")}. Legitimacy: ${str(d["legitimacy"])}. Europe: ${str(d["europe"])}.`;
    }
    case "ScoreCheck": {
      const rows = Array.isArray(d["standings"]) ? (d["standings"] as Data[]) : [];
      const scores = rows.map((r) => `${n.faction(r["faction"])} ${str(r["score"])}${r["threshold"] === undefined ? "" : ` of ${str(r["threshold"])}`}${r["harm"] === undefined ? "" : ` with ${str(r["harm"])} Harm`}`).join(", ");
      if (d["final"] === true) return `Final scores: ${scores}. Final margins: ${rows.map((r) => `${n.faction(r["faction"])} ${signed(num(r["margin"]))}`).join(", ")}. The higher margin wins.`;
      const met = Array.isArray(d["qualified"]) ? (d["qualified"] as unknown[]).map(n.faction) : null;
      return `Victory check: ${scores}.${met === null ? "" : met.length === 0 ? " No faction meets its goal, so the game continues." : ` ${met.join(" and ")} ${met.length === 1 ? "meets its goal" : "meet their goals"}.`}`;
    }
    case "GameEnded":
      return `Game over: ${d["winner"] === null || d["winner"] === undefined ? "no winner" : `${n.faction(d["winner"])} wins`}${d["reason"] === "victory check" ? " at the victory check" : d["reason"] === undefined ? "" : " at final scoring"}.`;
    case "StopRuleFlag":
      return flagged(d, n);
    case "Undo":
      return "The last action was undone.";
    case "EffectSkipped":
      return skipped(e, d, n, why ?? reason);
    case "EffectApplied":
      return applied(e, d, n, by, who, lead);
    case "CardNote":
      return e.note ?? by("Card note");
    default:
      return by(words(e.kind));
  }
}

/** " Pieces now: State 3, PKK 2." for a change of Control; empty in a log from before the count. */
function pieceCount(d: Data, n: ReturnType<typeof namer>): string {
  const pieces = d["pieces"];
  if (typeof pieces !== "object" || pieces === null) return "";
  return ` Pieces there now: ${Object.entries(pieces).map(([f, c]) => `${n.faction(f)} ${str(c)}`).join(", ")}.`;
}

const signed = (x: number): string => (x < 0 ? `−${String(-x)}` : `+${String(x)}`);

/** A playtest flag: something for the designer to look at. It changes nothing in the game. */
function flagged(d: Data, n: ReturnType<typeof namer>): string {
  const lead = "For the designer, no effect on the game:";
  if (d["rule"] === 3 && d["action"] !== undefined) return `${lead} ${words(str(d["action"]).split(".").at(-1) ?? "")} causes harm, but it improved the position of ${n.the(d["faction"])} by ${str(d["netChange"])}.`;
  if (d["rule"] === 4) return `${lead} ${n.the(d["faction"])} won with ${str(d["harm"])} Harm, above the limit of ${str(d["limit"])}.`;
  if (d["rule"] === 6) return `${lead} ${n.the(d["faction"])} could only pass on several cards in a row.`;
  return `${lead} this action of ${n.the(d["faction"])} needs a check.`;
}

/** What each switch says when it turns on and off. */
const FLAGS: Readonly<Record<string, readonly [on: string, off: string]>> = {
  law3175: ["Law 3175 is now in force: the State may recruit Village Guards", "Law 3175 is no longer in force"],
  closureCase: ["A closure case against the legal party is now open", "The closure case against the legal party is closed"],
  northernIraqVacuum: ["The Northern Iraq Vacuum is now in effect for the rest of the game", "The Northern Iraq Vacuum has ended"],
  captured: ["The PKK Leadership is captured: PKK income is lower from now on", "The PKK Leadership is no longer captured"],
  ceasefireDeclaredByPkk: ["The ceasefire is recorded as declared by the PKK", "The PKK ceasefire declaration has ended"],
  villageClearance: ["Village Clearance is now available", "Village Clearance is no longer available"],
  covertAction: ["Covert Action is now available", "Covert Action is no longer available"],
  declareCeasefire: ["The PKK may now declare a ceasefire", "The PKK may no longer declare a ceasefire"],
  extendedPowers: ["The State may now move Emergency Rule to OHAL Extended Powers", "The State may no longer move Emergency Rule to OHAL Extended Powers"],
  returnByCivicAction: ["Civic Action may now return displaced people", "Civic Action may no longer return displaced people"],
  hotPursuit: ["The State may now use early hot pursuit into the KDP Zone", "Early hot pursuit into the KDP Zone has ended"],
};

const PROCEDURES: Readonly<Record<string, string>> = {
  "hizbullah.unattributed": "The unattributed killings had no target: no listed space has an Office or a Guerrilla",
  "ceasefire.accept": "The State could not accept a ceasefire: none is Declared, or the State broke the restraint",
  "ceasefire.declare": "No new ceasefire was declared: one is already in force",
  "legal.localWins": "No Office was placed: the legal party is not active now",
};

function skipped(e: HistoryEntry, d: Data, n: ReturnType<typeof namer>, why: string | null): string {
  const tail = why === null ? "" : ` (${why})`;
  if (d["effect"] === "operation" && d["reason"] === "noLegalReplacement") {
    return `The ${words(str(d["action"]).split(".").at(-1) ?? "")} could not continue because no legal, affordable replacement was available.`;
  }
  const some = counted(num(d["count"]), str(d["piece"]));
  switch (d["effect"]) {
    case "placePieces":
      return d["reason"] === "absent" ? `${some} could not be taken from ${n.space(d["space"])}: it does not have that many${tail}.`
        : `${some} could not be placed in ${n.space(d["space"])}: ${d["reason"] === "stacking" ? "the space is at its piece limit" : "none is left in Available"}${tail}.`;
    case "movePieces":
      return `${some} could not move from ${n.space(d["from"])} to ${n.space(d["to"])}: ${d["reason"] === "stacking" ? "the target is at its piece limit" : `${n.space(d["from"])} does not have that many`}${tail}.`;
    case "removePieces":
      return `${some} could not be removed from ${n.space(d["space"])}: it does not have that many${tail}.`;
    case "setPieceState":
      return `No ${words(str(d["piece"]))} flipped in ${n.space(d["space"])}: none was there to flip${tail}.`;
    case "transferPool":
      return `${words(str(d["piece"]))} did not move between supplies: none was left there${tail}.`;
    case "placeMarker":
      return `No ${markerName(d)} marker was placed in ${n.space(d["space"])}: none is left in the supply${tail}.`;
    case "removeMarker":
    case "flipMarker":
      return `No ${markerName(d)} marker changed in ${n.space(d["space"])}: none is there${tail}.`;
    case "shiftLevel": {
      const why2 = d["reason"] === "end" ? "it is already at the end of the scale" : d["reason"] === "block" ? "a marker there blocks the shift" : d["reason"] === "cap" ? "an Office there keeps it at a Passive level" : "it has no support level";
      return `${n.space(d["space"])} did not shift${num(d["steps"]) > 1 ? ` ${str(d["steps"])} levels` : ""}: ${why2}${tail}.`;
    }
    case "setTrack":
      return `${n.track(d["track"])} did not change: this needs ${words(str(d["ifEquals"]))}, and it is ${words(str(d["before"]))}${tail}.`;
    case "procedure":
      return `${PROCEDURES[str(d["procedure"])] ?? "This step had no effect"}${tail}.`;
    case "freeAction":
      return `The free ${words(str(d["action"]).split(".").pop() ?? "")} was declined${tail}.`;
    case "legalPolitics":
      return "Legal Politics skipped: Legal Space is Absent.";
    case "income":
      return "No income in the final Propaganda round.";
    case "victoryCheck":
      return "No victory check in the first Propaganda round.";
    case "revealCard":
      return "No card left to reveal.";
    case "always":
      return `The Always line of "${e.cardTitle ?? "this card"}" needs a choice and was skipped.`;
    case "specialActivity":
      // A log from before `why` has only the violation codes, which mean nothing to a player.
      return `The ${words(str(d["action"]).split(".").pop() ?? "")} Special Activity did not happen. ${str(d["why"]) || "It was not legal when its turn came."}`;
    case "coerceShift":
      return `Coerce could not shift ${n.space(d["space"])}: a marker blocks it.`;
    case "assault":
      return `Assault in ${n.space(d["space"])}: ${str(d["count"])} more could be removed, but no legal target was left.`;
    default:
      return `${words(str(d["effect"]) || "effect")} skipped${tail}.`;
  }
}

function applied(e: HistoryEntry, d: Data, n: ReturnType<typeof namer>, by: (t: string) => string, who: (p: unknown) => string, lead: (s: string, r: string) => string): string {
  const count = num(d["count"]);
  switch (d["effect"]) {
    case "diplomacyRoll": {
      const parts = Array.isArray(d["parts"]) ? (d["parts"] as Data[]) : [];
      const total = parts.length === 0 ? "" : `, ${parts.map((p) => `${signed(num(p["n"]))} (${str(p["why"])})`).join(", ")}, total ${str(d["result"])}`;
      if (d["needed"] === undefined) return `Diplomacy in ${n.space(d["target"])}: rolled ${str(d["raw"])}, modified result ${str(d["result"])}.`;
      return `Diplomacy in ${n.space(d["target"])}: rolled ${str(d["raw"])}${total}. It needs ${str(d["needed"])} or more. ${num(d["result"]) >= num(d["needed"]) ? "Success" : "No change"}.`;
    }
    case "addModifier":
      return `"${e.cardTitle ?? "This card"}" now has a lasting effect ${d["duration"] === "game" ? "for the rest of the game" : "until the next Reset"}.`;
    case "discardMomentum":
      return `The lasting effect of "${e.cardTitle ?? "a card"}" ended at Reset.`;
    case "overflow": {
      // The first track could not take the whole loss, so this track pays for the rest.
      const paid = num(d["before"]) - num(d["after"]);
      const unpaid = num(d["lost"]) > 0 ? ` Only ${String(paid)} of the ${str(d["cost"])} could be paid.` : "";
      const source = d["source"] === undefined ? "The track" : n.track(d["source"]);
      return `${by(`${source} is already at its lowest, so ${n.track(d["track"])} must pay ${str(d["cost"])} instead (${str(d["before"])} → ${str(d["after"])})`)}${unpaid}`;
    }
    case "adjustTrack": {
      const delta = num(d["after"]) - num(d["before"]);
      const lost = num(d["lost"]) > 0 ? `, ${str(d["lost"])} more not applied: the track is at its limit` : "";
      if (delta === 0) return by(`${n.track(d["track"])} stayed at ${str(d["after"])}${lost === "" ? "" : ` (${lost.slice(2)})`}`);
      return by(`${n.track(d["track"])} ${delta > 0 ? "rose" : "fell"} by ${String(Math.abs(delta))} (${str(d["before"])} → ${str(d["after"])}${lost})`);
    }
    case "setTrack":
    case "stepOrdinal":
      return d["before"] === d["after"]
        ? by(`${n.track(d["track"])} stayed at ${words(str(d["after"]))}`)
        : by(`${n.track(d["track"])} changed from ${words(str(d["before"]))} to ${words(str(d["after"]))}`);
    case "setFlag":
      return by(FLAGS[str(d["flag"])]?.[d["after"] === true ? 0 : 1] ?? `${words(str(d["flag"]))} is now ${d["after"] === true ? "in force" : "off"}`);
    case "placePieces":
      return by(lead(who(d["piece"]), `placed ${piece(count, d["piece"], d["face"])} in ${n.space(d["space"])}`));
    case "movePieces": {
      const flipped = d["arrive"] !== undefined && d["arrive"] !== d["face"] ? `, now ${words(str(d["arrive"]))}` : "";
      return by(lead(who(d["piece"]), `moved ${piece(count, d["piece"], d["face"])} from ${n.space(d["from"])} to ${n.space(d["to"])}${flipped}`));
    }
    case "removePieces": {
      const to = d["to"] === undefined || d["to"] === "available" ? "" : ` to ${words(str(d["to"]))}`;
      return by(`${piece(count, d["piece"], d["face"])} removed from ${n.space(d["space"])}${to}`);
    }
    case "setPieceState":
      return by(`${counted(count, str(d["piece"]))} in ${n.space(d["space"])} flipped from ${words(str(d["from"]))} to ${words(str(d["to"]))}`);
    case "placeMarker":
      return by(`${markerName(d)} marker placed in ${n.space(d["space"])}`);
    case "removeMarker":
      return by(`${markerName(d)} marker removed from ${n.space(d["space"])}`);
    case "flipMarker":
      return by(`${words(str(d["marker"]))} marker in ${n.space(d["space"])} flipped from ${words(str(d["from"]))} to ${words(str(d["to"]))}`);
    case "shiftLevel":
      return by(`${n.space(d["space"])} shifted from ${n.level(d["before"])} to ${n.level(d["after"])}`);
    case "transferPool":
      return by(`${counted(count, str(d["piece"]))} moved from ${words(str(d["from"]))} to ${words(str(d["to"]))}`);
    default:
      return by(`${words(str(d["effect"]) || "effect")} applied`);
  }
}

function markerName(d: Data): string {
  const side = d["side"] === undefined || d["side"] === "default" ? "" : ` (${words(str(d["side"]))})`;
  return `${words(str(d["marker"]))}${side}`;
}

function parse(e: HistoryEntry): Data {
  try {
    const d = JSON.parse(e.data) as unknown;
    return typeof d === "object" && d !== null ? (d as Data) : {};
  } catch {
    return {};
  }
}

/**
 * Plain lines for one action's entries. `playerOnly` drops bookkeeping (Last action box). A cost
 * folds in the Resources change that follows it, so "spent 1 Resource ... (5 → 4)" is one line.
 */
export function plainLines(entries: readonly HistoryEntry[], view: BoardView, actor: string | null, playerOnly: boolean): PlainLine[] {
  const out: PlainLine[] = [];
  const data = entries.map(parse);
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const d = data[i] ?? {};
    if (e === undefined || (playerOnly && BOOKKEEPING.has(e.kind))) continue;
    const next = data[i + 1];
    // The line after a raw roll gives the roll, what it needed and the result.
    if (e.kind === "DieRolled" && (next?.["purpose"] === "attackResult" || next?.["effect"] === "diplomacyRoll")) continue;
    let text = sentence(e, d, view, actor);
    if (e.kind === "CostPaid" && next?.["effect"] === "adjustTrack" && next["track"] === d["track"]) {
      text = `${text} (${str(next["before"])} → ${str(next["after"])}).`;
      i++;
    } else if (e.kind === "CostPaid") {
      text = `${text}.`;
    }
    out.push({ id: e.entry_id, text, rule: e.rule, note: e.testRule });
  }
  return out;
}

/** Plain heading for one action, from its faction and box ("PKK took the Event"). */
export function actionTitle(action: { readonly faction: string | null; readonly box: string | null; readonly summary: string; readonly phase: string }, view: BoardView): string {
  const who = view.factions.find((f) => f.id === action.faction)?.name ?? (action.faction === null ? null : words(action.faction));
  if (who === null) return action.phase === "propaganda" ? "Propaganda step" : action.summary.startsWith("Setup") ? "Game set up" : "Game advanced";
  if (action.box === "event") return `${who} took the Event`;
  if (action.box === "pass") return `${who} passed`;
  return action.box === null ? `${who} acted` : `${who} chose ${words(action.box)}`;
}

type Effect = ValidationResult["preview"]["effects"][number];

/** One preview line for an effect the command will apply (UC-9): the same names as the log, in
 * the imperative, since it has not happened yet. */
export function previewLine(e: Effect, view: BoardView): string {
  const n = namer(view);
  const some = (c: number | "all", id: string): string => (c === "all" ? `all ${words(id)}` : counted(c, id));
  switch (e.type) {
    case "adjustTrack":
      return `${n.track(e.track)} ${e.delta < 0 ? "−" : "+"}${String(Math.abs(e.delta))}`;
    case "setTrack":
      return `Set ${n.track(e.track)} to ${words(String(e.value))}`;
    case "stepOrdinal":
      return `Move ${n.track(e.track)} ${String(e.steps)} step${e.steps === 1 ? "" : "s"} ${e.direction === "next" ? "up" : "down"}`;
    case "placePieces":
      return `Place ${piece(e.count, e.piece, e.state)} in ${n.space(e.space)}`;
    case "removePieces":
      return `Remove ${piece(e.count, e.piece, e.state)} from ${n.space(e.space)}${e.to === "available" ? "" : " to Out of Play"}`;
    case "movePieces":
      return `Move ${piece(e.count, e.piece, e.state)} from ${n.space(e.from)} to ${n.space(e.to)}${e.toState === null ? "" : `, now ${words(e.toState)}`}`;
    case "setPieceState":
      return `Flip ${some(e.count, e.piece)} in ${n.space(e.space)} from ${words(e.from)} to ${words(e.to)}`;
    case "transferPool":
      return `Move ${some(e.count, e.piece)} from ${words(e.from)} to ${words(e.to)}`;
    case "placeMarker":
      return `Place ${markerName({ marker: e.marker, side: e.side })} marker in ${n.space(e.space)}`;
    case "removeMarker":
      return `Remove ${markerName({ marker: e.marker, side: e.side })} marker from ${n.space(e.space)}`;
    case "flipMarker":
      return `Flip ${words(e.marker)} marker in ${n.space(e.space)} to ${words(e.side)}`;
    case "setFlag":
      return `${words(e.flag)} ${e.value ? "in force" : "off"}`;
    case "shiftLevel":
      return `Shift ${n.space(e.space)} ${String(e.steps)} level${e.steps === 1 ? "" : "s"} toward ${words(e.direction)}`;
  }
}
