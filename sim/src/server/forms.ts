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
  {id: "state.cross-border", label: "Cross-Border", cost: "+2, or 0 at Aligned", summary: "Before a Sweep or an Assault, move up to 6 Troops from Hakkari or Şırnak into the KDP Zone or the PUK Zone. The zone's posture must allow entry. In C1 and C2 the hot pursuit option may allow entry to the KDP Zone at any posture, with at most 3 Troops there (Rule 4.2.2).", fields: [moves], subAction: null, timing: "before"},
  {id: "state.village-clearance", label: "Village Clearance", cost: "Legitimacy 2 x Pop", summary: "Forced evacuation of a village area. It goes with a Sweep or a Garrison, from C3, at OHAL or OHAL Extended Powers. Choose one Mountain or Plain space that the Operation selected. It needs State Control, Troops, Police, no Displacement marker and Neutral or Opposition. The space shifts 1 level toward Neutral. Legitimacy falls by 2 x Pop. Place a new Displacement marker and a State Harm marker there. Place a Reception marker in the city you choose. If no Reception marker is left, Legitimacy falls by 1 instead. All Guerrillas there become Active. If an Office is there, Legitimacy falls by 1 more. The space keeps its Pop. The new Displacement marker costs 1 Legitimacy at the next Propaganda round (Rule 4.2.4).", fields: [{key: "reception", label: "Reception space", kind: "select", options: ["diyarbakir-city", "western-cities"]}], subAction: null},
  {id: "state.covert-action", label: "Covert Action", cost: "0. Hidden: Legitimacy 2 when revealed", summary: "Covert Killings. It goes with a Garrison or a Sweep, from C3, at Legitimacy 4 or more. Choose one space with State Control, Police, an Underground Guerrilla and no Office. The space need not be one the Operation selected. Remove 1 Underground Guerrilla and place 1 face-down Covert marker. When the marker is revealed, it becomes State Harm and Legitimacy falls by 2. An Event, Propaganda or final scoring can reveal it. Each face-down marker costs the State 2 points at each victory check (Rule 4.2.5).", fields: [], subAction: null},
  {id: "state.diplomacy", label: "Diplomacy", cost: "2", summary: "Choose Syria, KDP, PUK or Europe. Roll one die. A result of 5 or more moves the host one step toward Hostile, or lowers Europe by 1. A move from Hostile to Aligned needs 6 or more. High Legitimacy adds 1 and low Legitimacy subtracts 1. KDP adds 1 from C3. Syria subtracts 1 before C5 (Rule 4.2.3).", fields: [], subAction: null},
  {id: "pkk.host-pressure", label: "Host Pressure", cost: "2", summary: "Choose Syria, KDP or PUK, with a PKK piece there. Roll one die. A high roll moves the host one step toward Host. A low roll moves it one step toward Hostile. Syria also needs the Leadership marker to be Present (Rule 4.3.4).", fields: [], subAction: null},
  { id: "state.train", label: "Train", cost: "2 per space", summary: "Pick one option per space. Option 1: place up to 3 Troops and Police in a City or a space with a State Base. Option 2: after Law 3175, place up to 2 Village Guards in a Mountain or Plain space with State Control and Police. Option 3: in a Mountain or Plain space with State Control, replace 2 Police with 1 State Base. A space holds at most 2 State Bases. In one space you may also pay for Civic Action, which shifts it toward Support. When you run out of a piece, you may take one from another map space (Rule 3.2.1).", subAction: civicAction, fields: [{ key: "option", label: "Option", kind: "select", options: ["place", "guards", "base"] }, { key: "troops", label: "Troops", kind: "number" }, { key: "police", label: "Police", kind: "number" }, { key: "count", label: "Guards", kind: "number" }] },
  { id: "state.garrison", label: "Garrison", cost: "2 total", summary: "Move up to 6 Police between domestic spaces, never into or out of Western Cities. Then choose one space with Police. Each Police and Village Guard there makes 1 Underground Guerrilla Active. In Mountains, 2 of them make 1 Active. Leave Activate empty for the maximum (Rule 3.2.2).", subAction: null, fields: [routes, { key: "activate", label: "Activate up to", kind: "number", blank: "max" }] },
  { id: "state.sweep", label: "Sweep", cost: "2 per space, 1 at OHAL Extended Powers", summary: "Choose domestic spaces other than Western Cities. Move Troops in from adjacent spaces, 1 step only. Then each Troop, Police and Village Guard there makes 1 Underground Guerrilla Active. In Mountains, 2 of them make 1 Active (Rule 3.2.3).", subAction: null, fields: [moves] },
  { id: "state.assault", label: "Assault", cost: "2 per space", summary: "Choose domestic spaces with Troops. Each Troop removes 1 PKK piece. In Mountains, 2 Troops remove 1 piece. In a City, Police count as Troops. Active Guerrillas go first. A Base goes only when no Guerrilla, Underground or Active, remains there. Underground Guerrillas are never removed (Rule 3.2.4).", subAction: null, fields: [] },
  { id: "pkk.rally", label: "Rally", cost: "1 per location", summary: "Choose domestic spaces without a Displacement marker, host boxes that allow Rally, or Europe. A City at Support qualifies only if it is Western Cities. Pick one option per space. Option 1: place 1 Guerrilla, or up to Pop + PKK Bases where a PKK Base is. Leave Guerrillas empty for the maximum. Option 2: replace 2 Guerrillas with 1 PKK Base, never in Iran or Western Cities. Option 3: turn all Guerrillas there Underground. A Rally in Europe raises Europe by 1. With the Europe Ban marker it costs 2 and Europe stops at 3. In one domestic space with a PKK Base or PKK Control you may also pay for Agitation, which shifts it toward Opposition. When you run out of a piece, you may take one from another map space (Rule 3.3.1).", subAction: agitate, fields: [{ key: "option", label: "Option", kind: "select", options: ["place", "base", "flip"], default: "place", notAt: ["europe"] }, { key: "count", label: "Guerrillas", kind: "number", blank: "max", blankIsMax: true, when: { option: "place" }, notAt: ["europe"] }] },
  { id: "pkk.march", label: "March", cost: "1 per destination", summary: "Move Guerrillas 1 step from adjacent spaces into each destination, never into Western Cities or Europe. A host's posture, Iran included, can close its box. Iran holds at most 4 Guerrillas. A group becomes Active when two things are true. The destination is at Support, or the group crosses a border. The group plus the State pieces there is more than 3. A Restricted host box costs 1 more and always makes the group Active (Rule 3.3.2).", subAction: null, fields: [moves] },
  { id: "pkk.attack", label: "Attack", cost: "1 per space", summary: "Choose spaces with Guerrillas and State pieces. All Guerrillas there become Active. Roll one die per space. The Attack succeeds when the roll is less than or equal to the number of Guerrillas. A success removes up to 2 State pieces. The same roll then decides PKK losses, only if Troops were removed. When it is less than or equal to the number of Troops before the Attack, remove 1 Guerrilla per Troop removed. A roll of 1 also places 1 Underground Guerrilla. When you run out of Guerrillas, you may take one from another map space (Rule 3.3.3).", subAction: null, fields: [{ key: "prefer", label: "Remove first", kind: "select", options: ["troops", "police"] }, { key: "remove", label: "Remove up to", kind: "number", blank: "max" }] },
  { id: "pkk.coerce", label: "Coerce", cost: "1 per space, 2 at Pop 3+", summary: "Choose Neutral or Support spaces with an Underground Guerrilla and no Displacement marker. One Guerrilla there becomes Active. Place a Coercion marker. A space at Support also shifts 1 level toward Neutral. A space that already has a Coercion marker gets no second marker and no shift. A PKK Harm marker also blocks the shift. Coercion counts as PKK Harm (Rule 3.3.4).", subAction: null, fields: [] },
  { id: "state.air-mobility", label: "Air Mobility", cost: "0", summary: "Move up to 4 Troops among up to 3 domestic spaces. The spaces they leave count among the 3 (Rule 4.2.1).", subAction: null, fields: [moves] },
  { id: "pkk.ambush", label: "Ambush", cost: "0", summary: "Choose up to 2 of the Attack spaces, each with an Underground Guerrilla. In each, 1 Underground Guerrilla becomes Active and 1 State piece is removed, with no roll. The normal Attack then follows, with its roll and any PKK losses (Rule 4.3.1).", subAction: null, fields: [], timing: "before" },
  { id: "pkk.extort", label: "Extort", cost: "0", summary: "Choose any spaces that qualify. In each, 1 Underground Guerrilla becomes Active and the PKK gains 1 Resource. A domestic space needs Pop 1 or more, an Underground Guerrilla and no Displacement marker. A host box needs an Underground Guerrilla and a Host or Tolerant posture. Iran never qualifies. PKK Control is not needed (Rule 4.3.2).", subAction: null, fields: [] },
  { id: "pkk.strike-collaborators", label: "Strike Collaborators", cost: "1 per space", summary: "This needs Law 3175. You may do it before or after the Operation. Choose up to 2 spaces, each with an Underground Guerrilla and a Village Guard. Remove up to 2 Guards in total. In each space 1 Guerrilla becomes Active and you place a PKK Harm marker. Europe falls by 1. Warning: the PKK Harm marker blocks Agitation shifts in that space until the PKK pays 2 to remove it (Rule 4.3.3).", subAction: null, fields: [{ key: "guards", label: "Guards", kind: "number", default: "1" }] },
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
