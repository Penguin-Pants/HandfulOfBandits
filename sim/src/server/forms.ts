import { modifierLimit, hasModifier } from "../engine/core/modifiers.ts";
import type { GameState, Ruleset } from "../engine/core/types.ts";
import { MOD } from "../engine/coin/modifiers.ts";
import { PIECE } from "../engine/coin/ops/ids.ts";
import { takeSources } from "../engine/coin/ops/take.ts";
// Plan form metadata per action (11 P2-15 risk: one generic form driven by handler metadata).
// Fields describe each location's `perLocation` choices in the ActionPlan (05 s3.1).

export interface FormField {
  readonly key: string;
  readonly label: string;
  readonly kind: "select" | "number" | "moves" | "take";
  readonly options?: readonly string[];
  /** Word shown while a number is unset (the handler's default), such as "max". */
  readonly blank?: string;
  /** The handler's value when unset, shown and sent as the starting value. */
  readonly default?: string;
  /** Shown and sent only while these other fields hold these values (plan 48 R10). */
  readonly when?: Readonly<Record<string, string>>;
  /** Locations where the field is not shown or sent, such as the Europe track (plan 48 R10). */
  readonly notAt?: readonly string[];
  /** The blank value is the per-space limit the server reports (plan 48 R10, R11). */
  readonly blankIsMax?: boolean;
  /** `take` fields: the piece type to take from the map (DEC-107). `options` lists the spaces that hold it. */
  readonly piece?: string;
  /** `take` fields: how many of `piece` are Available now. The UI opens the field when none is (DEC-107). */
  readonly available?: number;
}

export interface ActionForm {
  readonly id: string;
  readonly label: string;
  readonly cost: string;
  /** What the action does, in plain words (research 06). */
  readonly summary: string;
  readonly fields: readonly FormField[];
  /** Sub-action this Op may carry in one location (Civic Action, Agitate), with its spend fields. */
  readonly subAction: { readonly id: string; readonly fields: readonly FormField[]; readonly maxSpaces?: number } | null;
  /** Timing an SA must use (DEC-16), when fixed. */
  readonly timing?: "before" | "after";
}

const spend = (key: string, label: string): FormField => ({ key, label, kind: "number" });
const civicAction = { id: "civicAction", fields: [spend("coercion", "Remove Coercion"), spend("reception", "Remove Reception"), spend("stateHarm", "Remove State Harm"), spend("displacement", "Remove Displacement"), spend("shifts", "Shifts")] };
const agitate = { id: "agitate", fields: [spend("coercion", "Remove Coercion"), spend("pkkHarm", "Remove PKK Harm"), spend("shifts", "Shifts")] };
// Moves are built on the map (UC-5): a drag from a space to its destination adds a move.
const moves: FormField = { key: "moves", label: "Moves", kind: "moves" };
const routes: FormField = { key: "moves", label: "Police moves", kind: "moves" };

export const actionForms: readonly ActionForm[] = [
  {id: "state.cross-border", label: "Cross-Border", cost: "+2, or 0 at Aligned", summary: "Before Sweep or Assault in KDP or PUK Zone, move up to 6 Troops from Hakkari or Şırnak. Posture controls access; early hot pursuit allows at most 3 Troops in KDP (06 s3.2).", fields: [moves], subAction: null, timing: "before"},
  {id: "state.village-clearance", label: "Village Clearance", cost: "Legitimacy 2 x Pop", summary: "Forced evacuation of a village area. With Sweep or Garrison, at OHAL or OHAL Extended Powers, from C3. In one selected Mountain or Plain space with State Control, Troops and Police, at Neutral or Opposition and with no Displacement marker: shift 1 level toward Neutral, Legitimacy -2 x Pop, place Displacement (New) and State Harm, place Reception in Diyarbakır City or Western Cities and Activate all Guerrillas. An Office there costs Legitimacy 1 more. The space keeps its Pop. New Displacement costs Legitimacy 1 at the next Propaganda round (06 s3.4).", fields: [{key: "reception", label: "Reception space", kind: "select", options: ["diyarbakir-city", "western-cities"]}], subAction: null},
  {id: "state.covert-action", label: "Covert Action", cost: "0. Hidden: Legitimacy 2 when revealed", summary: "Covert Killings. With Garrison or Sweep, from C3, at Legitimacy 4 or more. In one space with State Control, Police and an Underground Guerrilla: remove 1 Underground Guerrilla without Activation and place 1 face-down Covert marker. The space need not be one the Operation selected. When the marker is revealed (by Event, Propaganda exposure or final scoring), it becomes State Harm and Legitimacy -2. Each unrevealed marker costs the State 2 at each victory check (06 s3.5, 09 s3).", fields: [], subAction: null},
  {id: "state.diplomacy", label: "Diplomacy", cost: "2", summary: "Choose one host box other than Iran, or Europe. Roll with Legitimacy, campaign and target modifiers (06 s3.3).", fields: [], subAction: null},
  {id: "pkk.host-pressure", label: "Host Pressure", cost: "2", summary: "Choose one host box other than Iran, with a PKK piece. Roll to improve access; a backfire worsens it. Syria needs Leadership Present (06 s5.4).", fields: [], subAction: null},
  { id: "state.train", label: "Train", cost: "2 per space", summary: "Pick one option per space. Place up to 3 Troops and Police in a City or a space with a State Base. Or, after Law 3175, in a Mountain or Plain space with State Control and Police, place up to 2 Village Guards. Or, in a Mountain or Plain space with State Control, replace 2 Police with 1 State Base (at most 2 Bases there). In one space you may also pay for Civic Action, which shifts it toward Support (06 s2.1). With none Available, you may take a piece of that type from another map space (rules 1.4.2).", subAction: civicAction, fields: [{ key: "option", label: "Option", kind: "select", options: ["place", "guards", "base"] }, { key: "troops", label: "Troops", kind: "number" }, { key: "police", label: "Police", kind: "number" }, { key: "count", label: "Guards", kind: "number" }] },
  { id: "state.garrison", label: "Garrison", cost: "2 total", summary: "Move up to 6 Police between domestic spaces, never into or out of Western Cities. Then, in one space with Police, flip up to 1 Underground Guerrilla Active per Police and Village Guard there (1 per 2 in Mountains). Leave Activate empty for the maximum (06 s2.2; decision 20).", subAction: null, fields: [routes, { key: "activate", label: "Activate up to", kind: "number", blank: "max" }] },
  { id: "state.sweep", label: "Sweep", cost: "2 per space", summary: "In domestic spaces other than Western Cities: move Troops 1 step from adjacent spaces in, then flip 1 Underground Guerrilla Active per Troop, Police and Village Guard there (1 per 2 in Mountains) (06 s2.3).", subAction: null, fields: [moves] },
  { id: "state.assault", label: "Assault", cost: "2 per space", summary: "In domestic spaces with Troops, remove 1 Active PKK piece per Troop (1 per 2 Troops in Mountains; in a City, Police count as Troops). Active Guerrillas go first. A Base goes only when no Guerrilla, Underground or Active, remains there. Underground Guerrillas are never removed (06 s2.4).", subAction: null, fields: [] },
  { id: "pkk.rally", label: "Rally", cost: "1 per location", summary: "Select domestic spaces without a Displacement marker (a City at Support only in Western Cities), a host box whose posture allows it, or the Europe track (Europe +1; the Europe Ban marker caps it at 3). In each space: place Guerrillas (1, or where a PKK Base is, up to Pop + PKK Bases; leave Guerrillas empty for the maximum), or replace 2 Guerrillas with 1 Base (never in Iran), or flip all Guerrillas Underground (no Base needed). In one domestic space with a PKK Base or PKK Control you may also pay for Agitation, which shifts it toward Opposition (06 s4.1). With none Available, you may take a piece of that type from another map space (rules 1.4.2).", subAction: agitate, fields: [{ key: "option", label: "Option", kind: "select", options: ["place", "base", "flip"], default: "place", notAt: ["europe"] }, { key: "count", label: "Guerrillas", kind: "number", blank: "max", blankIsMax: true, when: { option: "place" }, notAt: ["europe"] }] },
  { id: "pkk.march", label: "March", cost: "1 per destination", summary: "Move Guerrillas 1 step from adjacent spaces into each destination, never into Western Cities or Europe; a host posture, Iran included, can close a box. Iran holds at most 4 Guerrillas (doc 56 IR-16). A group flips Active if the destination is at Support or the group crosses a border, and the group plus the State pieces there is more than 3. Entering a Restricted host box costs 1 more and flips the group Active (06 s4.2).", subAction: null, fields: [moves] },
  { id: "pkk.attack", label: "Attack", cost: "1 per space", summary: "In a space with Guerrillas and State pieces: activate all Guerrillas and roll once. If the result is less than or equal to the number of Guerrillas, remove up to 2 State pieces. Apply attrition only if Troops are removed and the same die result is less than or equal to the number of Troops present before the Attack: remove 1 Guerrilla per Troop removed. Otherwise no attrition. Then a roll of 1 places 1 Underground Guerrilla (06 s4.3; DD-21). With none Available, you may take a piece of that type from another map space (rules 1.4.2).", subAction: null, fields: [{ key: "prefer", label: "Remove first", kind: "select", options: ["troops", "police"] }, { key: "remove", label: "Remove up to", kind: "number", blank: "max" }] },
  { id: "pkk.coerce", label: "Coerce", cost: "1 per space, 2 at Pop 3+", summary: "In a Neutral or Support space with an Underground Guerrilla and no Displacement marker: flip 1 Guerrilla Active and place a Coercion marker; a space at Support also shifts 1 step toward Neutral. A space that already has a Coercion marker gets no shift. Coercion counts as PKK Harm (06 s4.4).", subAction: null, fields: [] },
  { id: "state.air-mobility", label: "Air Mobility", cost: "0", summary: "Move up to 4 Troops among up to 3 domestic spaces; origins count among the 3. Free (06 s3.1).", subAction: null, fields: [moves] },
  { id: "pkk.ambush", label: "Ambush", cost: "0", summary: "In up to 2 Attack spaces, each with an Underground Guerrilla, first Activate 1 Underground Guerrilla and remove 1 State piece in the Attack order. Then resolve the normal Attack, including its roll and any attrition (06 s5.1, PA-06).", subAction: null, fields: [], timing: "before" },
  { id: "pkk.extort", label: "Extort", cost: "0", summary: "Gain 1 Resource, and flip 1 Guerrilla Active, in each space with Pop 1 or more, an Underground Guerrilla and no Displacement marker, and in each external box other than Iran whose host is Host or Tolerant with an Underground Guerrilla. No PKK Control needed (06 s5.2).", subAction: null, fields: [] },
  { id: "pkk.strike-collaborators", label: "Strike Collaborators", cost: "1 per space", summary: "Needs Law 3175. In up to 2 spaces with an Underground Guerrilla and a Village Guard: remove up to 2 Guards in total, and in each space flip 1 Guerrilla Active and place PKK Harm. Europe -1. Warning: the PKK Harm marker blocks Agitation shifts in that space until the PKK pays 2 to remove it (06 s5.3, 07 s1.3).", subAction: null, fields: [{ key: "guards", label: "Guards", kind: "number", default: "1" }], timing: "before" },
];

/** Piece types each placing action may take from the map (DEC-107). */
const PLACES: Readonly<Record<string, readonly string[]>> = {
  "pkk.rally": [PIECE.guerrilla, PIECE.pkkBase],
  "state.train": [PIECE.troops, PIECE.police, PIECE.stateBase],
  "pkk.attack": [PIECE.guerrilla],
};

/**
 * DEC-107: one `take` field per placed type with a map source. A draft may need more than is
 * Available, so the field is offered at any supply, with the Available count. The UI hides the target
 * space from the options; the server judges the draft.
 */
export function takeFields(ruleset: Ruleset, state: GameState, action: string): FormField[] {
  return (PLACES[action] ?? []).flatMap((piece) => {
    const options = takeSources(ruleset, state, piece, "");
    return options.length === 0 ? [] : [{ key: `take:${piece}`, label: "Take from map", kind: "take" as const, piece, options, available: state.pools[piece]?.available ?? 0, notAt: ["europe"] }];
  });
}

/** Form choices that depend on active cards and on the loaded map. Rules still validate on the server. */
export function formsFor(ruleset: Ruleset, state: GameState): readonly ActionForm[] {
  const reception = ruleset.spaces.filter(s => s.tags.includes("receptionTarget")).map(s => s.id);
  return actionForms.map(f => f.id === "state.village-clearance" ? {
    ...f, fields: f.fields.map(x => x.key === "reception" ? {...x, options: reception} : x),
  } : f).map(f => f.id !== "pkk.rally" || f.subAction === null ? f : {
    ...f, subAction: {...f.subAction, maxSpaces: modifierLimit(state, MOD.extraAgitate, "maxSpaces", 1)},
    fields: hasModifier(state, MOD.academy) ? [...f.fields, {key: "extra", label: "Academy extra recruits", kind: "number" as const}] : f.fields,
  }).map(f => {
    const take = takeFields(ruleset, state, f.id);
    return take.length === 0 ? f : { ...f, fields: [...f.fields, ...take] };
  });
}
