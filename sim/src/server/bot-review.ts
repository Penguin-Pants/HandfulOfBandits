// Presentation data for one committed bot command. The store and replay use the original logs.
import type { Participant, ResolutionStep } from "../engine/core/exec.ts";
import type { AnyCommand, LogEntry, Ruleset } from "../engine/core/types.ts";
import type { PackageData } from "../package/validate.ts";
import type { LogEntryRow } from "../store/repos/log-entries.ts";
import { cardTitle, causeOf } from "./cause.ts";
import { actionForms } from "./forms.ts";
import type { HistoryEntry } from "./service.ts";
import { plainText, printedRef } from "./rulebook.ts";
import { promptText } from "./text.ts";
import { boardView, type BoardView } from "./view.ts";

export interface BotReviewStep {
  readonly name: string;
  readonly label?: string;
  readonly faction: string;
  readonly locations: readonly string[];
  readonly participants: readonly Participant[];
  readonly entries: readonly HistoryEntry[];
  readonly view: BoardView;
  readonly notice?: string;
}

export interface BotReview {
  readonly branchId: string;
  readonly stateHash: string;
  readonly steps?: readonly BotReviewStep[];
}

/**
 * Log rows of one action with their plain-language parts: the cause, the card title, the printed rule and
 * the note of a test rule. Civic Action and Agitation share a design reference, so the cost row before
 * a step tells whose step it is.
 */
export function enrichEntries(ruleset: Ruleset, data: Pick<PackageData, "assumptions">, rows: readonly LogEntryRow[]): HistoryEntry[] {
  let faction: string | null = null;
  return rows.map((row) => {
    const d = JSON.parse(row.data) as Record<string, unknown>;
    if (typeof d["faction"] === "string") faction = d["faction"];
    if (d["phase"] === "agitation") faction = "pkk";
    if (d["phase"] === "civicAction") faction = "state";
    const assumption = (data.assumptions ?? []).find((a) => a.id === row.assumption_ref);
    return {
      ...row,
      cause: causeOf(ruleset, row.rule_ref, d, faction),
      cardTitle: cardTitle(ruleset, d["card"] ?? d["cards"]),
      rule: printedRef(ruleset, row.rule_ref, faction),
      note: typeof d["text"] === "string" ? plainText(ruleset, d["text"]) : null,
      testRule: assumption === undefined ? null : `Test rule, the designer may change it: ${plainText(ruleset, assumption.text)}.`,
    };
  });
}

export function reviewSteps(
  ruleset: Ruleset, data: PackageData, command: AnyCommand, faction: string,
  captured: readonly ResolutionStep[], rows: ReadonlyMap<LogEntry, LogEntryRow>,
): BotReviewStep[] {
  const root = captured.at(-1);
  if (root === undefined) return [];
  let parts: readonly ResolutionStep[] = [root];
  if (command.type === "ChooseOperation") {
    parts = operationParts(root, captured.slice(0, -1));
  } else if (root.before.turn.phase === "propaganda") {
    const phase = captured.find(s => s.name !== root.name && s.faction === undefined);
    if (phase !== undefined) {
      const own = captured.filter(s => s.name === phase.name && s.faction === faction);
      const last = own.at(-1);
      parts = last === undefined
        ? [{ ...phase, entries: phase.name === "legalPolitics" ? [] : phase.entries }]
        : [{ ...last, entries: own.flatMap(s => s.entries) }];
    }
  }
  return parts.map((step, index) => {
    const card = command.type === "ChooseEvent" ? root.before.deck.currentCard : command.type === "PlayPivotal" ? command["card"] : null;
    const title = cardTitle(ruleset, card);
    const side = command.type === "ChooseEvent" ? command["side"] : null;
    const label = title === null ? actionForms.find(f => f.id === step.name)?.label : typeof side === "string" ? `${title} (${side})` : title;
    const pending = command.type === "ChooseOperation" && index === parts.length - 1 ? root.after.pending : null;
    const notice = (pending === null ? undefined : promptText(pending.prompt)) ?? step.notice ?? (step.name === "pkk.ambush" && step.locations !== undefined ? "Ambush resolved before the Attack roll in each affected space." : undefined);
    return {
      name: step.name, ...(label === undefined ? {} : { label }), faction,
      locations: step.locations ?? [],
      participants: step.participants,
      entries: enrichEntries(ruleset, data, step.entries.flatMap(e => rows.get(e) ?? [])),
      view: boardView(ruleset, data, step.after),
      ...(notice === undefined ? {} : { notice }),
    };
  });
}

function operationParts(root: ResolutionStep, captured: readonly ResolutionStep[]): readonly ResolutionStep[] {
  // 06 s5.1: Attack resolves Ambush within each space, before its roll. Group those effects
  // using the actual board at the last Ambush. The Attack step uses the board after all rolls.
  const ambushes = captured.filter(step => step.name === "pkk.ambush" && step.entries.some(e => e.kind === "EffectApplied"));
  const lastAmbush = ambushes.at(-1);
  const ambushEntries = ambushes.flatMap(step => step.entries);
  const parts = lastAmbush === undefined ? [...captured] : [
    { ...lastAmbush, locations: ambushes.flatMap(step => step.locations ?? []), entries: ambushEntries },
    ...captured.filter(step => step.name !== "pkk.ambush").map(step => ({ ...step, entries: step.entries.filter(e => !ambushEntries.includes(e)) })),
  ];
  const first = parts[0];
  if (first === undefined) return parts;
  // The restraint effects resolve before any part (07 s7.2).
  const prefix = root.entries.filter(e => e.kind === "EffectApplied" && !captured.some(step => step.entries.includes(e)));
  parts[0] = { ...first, entries: [...prefix, ...first.entries] };
  return parts;
}
