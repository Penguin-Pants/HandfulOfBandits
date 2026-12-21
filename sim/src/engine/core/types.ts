// Core engine types (05 s2, s3, s10; 03 s6.1).
// Every type is plain JSON, so canonicalJson can hash it (05 s8 item 6).
// Optional values are null, never a missing key. Every map is keyed by ID,
// so N factions need no type change (DEC-18).
import type { Exec } from "./exec.ts";
import type { RngState } from "./rng.ts";

export type FactionId = string;
export type SpaceId = string;
export type PieceTypeId = string;
export type MarkerTypeId = string;
export type TrackId = string;
export type CardId = string;
export type RuleRef = string;
export type AssumptionRef = string;

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject;
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

// The package compiles to a Ruleset (03 s5). These are the fields core reads.
// The P1-05 loader builds them from the P1-04 schema output (DEC-37). P1-07 primitives read
// stacking, levels, blocks, caps and overflow. P1-09 derive reads pop, Control and victory terms.

export interface RulesetFaction {
  readonly id: FactionId;
  readonly kind: "player" | "nonPlayer";
  /** Track that holds this faction's Resources. Null: none. */
  readonly resourcesTrack: TrackId | null;
}

export interface RulesetPiece {
  readonly id: PieceTypeId;
  readonly faction: FactionId;
  readonly count: number;
  /** Flip states, for example [underground, active]. Empty: one face (SINGLE_FACE in state.ts). */
  readonly states: readonly string[];
  /** Face a placement uses when the effect names none (05 s7). Null: SINGLE_FACE. */
  readonly placedAs: string | null;
  readonly startPool: "available" | "outOfPlay";
  readonly countsForControl: boolean;
}

export interface RulesetSpace {
  readonly id: SpaceId;
  /** Printed name from map.yaml, for messages. No rule reads it. */
  readonly name: string;
  readonly hasSupportScale: boolean;
  readonly kind: "domestic" | "external";
  readonly terrain: string | null;
  readonly pop: number;
  /** Rule tags from map.yaml, for example `noLandLinks` (04 s4.3). */
  readonly tags: readonly string[];
}

/** At most `max` of `pieces` in each space that matches every non-null filter (04 s4.3). */
export interface RulesetStacking {
  readonly pieces: readonly PieceTypeId[];
  readonly max: number;
  readonly spaceKind: "domestic" | "external" | null;
  readonly terrain: readonly string[] | null;
  readonly spaces: readonly SpaceId[] | null;
}

export type RulesetTrack =
  | {
      readonly id: TrackId;
      readonly kind: "numeric";
      readonly min: number;
      readonly max: number;
      /** A loss the track cannot pay costs `cost` per unpaid point on `track` (research 04 s3.2, DEC-41). */
      readonly overflow: { readonly track: TrackId; readonly cost: number } | null;
    }
  | { readonly id: TrackId; readonly kind: "ordinal"; readonly steps: readonly string[] };

export interface RulesetMarker {
  readonly id: MarkerTypeId;
  readonly count: number;
  /** Sides, for example [new, old]. Empty: one side (SINGLE_FACE in state.ts). */
  readonly sides: readonly string[];
  /** Shift directions this marker blocks in its space. */
  readonly blocks: readonly ("support" | "opposition")[];
  /** No shift takes a level past ±capsLevel in its space (DEC-39). Null: no cap. */
  readonly capsLevel: number | null;
}

// Condition and formula terms (04 s8): a closed set, no expression strings (03 s6.2).
// Space conditions hold for one space. Track, campaign and card conditions come with P2-05.

export type SpaceCondition =
  | {readonly type: "spaceIn"; readonly spaces: readonly SpaceId[]}
  | { readonly type: "spaceKind"; readonly kind: "domestic" | "external" }
  | { readonly type: "terrainIn"; readonly terrain: readonly string[] }
  /** Signed levels from Neutral (DEC-36). A space with no support scale never matches. */
  | { readonly type: "spaceLevelIn"; readonly levels: readonly number[] }
  | { readonly type: "control"; readonly faction: FactionId }
  /** At least one piece or marker of a listed type, on a listed face (absent `sides`: any face). */
  | { readonly type: "spaceHas"; readonly pieces: readonly PieceTypeId[]; readonly markers: readonly MarkerTypeId[]; readonly sides?: readonly string[] | undefined; readonly min?: number | undefined }
  | { readonly type: "all"; readonly of: readonly SpaceCondition[] }
  | { readonly type: "any"; readonly of: readonly SpaceCondition[] }
  | { readonly type: "not"; readonly of: SpaceCondition }
  // Card terms (P2-05, DEC-33). `selected` is the current forEachSpace pick.
  | { readonly type: "adjacentTo"; readonly space: SpaceRef }
  | { readonly type: "selected" }
  /** The inner condition holds in the named space, whatever space is being checked. */
  | { readonly type: "atSpace"; readonly space: SpaceId; readonly of: SpaceCondition }
  // Game terms: they ignore the space (04 s8).
  | { readonly type: "trackAtLeast"; readonly track: TrackId; readonly value: number }
  | { readonly type: "trackAtMost"; readonly track: TrackId; readonly value: number }
  | { readonly type: "trackIn"; readonly track: TrackId; readonly values: readonly string[] }
  | { readonly type: "flag"; readonly flag: string; readonly value: boolean }
  /** A named total from victory.yaml is at least `value`. */
  | { readonly type: "totalAtLeast"; readonly total: string; readonly value: number }
  /** Markers of the listed types on the map, all sides, are at least `value`. */
  | { readonly type: "markersAtLeast"; readonly markers: readonly MarkerTypeId[]; readonly value: number };

/** A space ID, or `selected`: the current forEachSpace pick (DEC-33). */
export type SpaceRef = SpaceId;

/** Pieces and markers count on the map only, never in pools. Null `where`: every space. */
export type FormulaTerm =
  | { readonly type: "sumPopWhere"; readonly where: SpaceCondition }
  | { readonly type: "countPieces"; readonly pieces: readonly PieceTypeId[]; readonly where: SpaceCondition | null }
  | {
      readonly type: "countMarkers";
      readonly markers: readonly MarkerTypeId[];
      /** Null: every side. */
      readonly sides: readonly string[] | null;
      readonly where: SpaceCondition | null;
    }
  | { readonly type: "trackValue"; readonly track: TrackId }
  | { readonly type: "divideFloor"; readonly of: FormulaTerm; readonly by: number }
  | { readonly type: "multiply"; readonly of: FormulaTerm; readonly by: number }
  | { readonly type: "add"; readonly terms: readonly FormulaTerm[] }
  | { readonly type: "constant"; readonly value: number };

/** victory.yaml subset (04 s4.9). Each list is a sum of terms. */
export interface RulesetVictory {
  readonly scores: Readonly<Record<FactionId, readonly FormulaTerm[]>>;
  /** The only source of Harm counts (DEC-38). */
  readonly harmCount: Readonly<Record<FactionId, readonly FormulaTerm[]>>;
  /** Named totals, for example Total Support. */
  readonly totals: Readonly<Record<string, readonly FormulaTerm[]>>;
}

/** sequence.yaml (04 s4.6). Box IDs: event, limitedOp, opOnly, opSa, pass. */
export interface RulesetSequence {
  readonly model: string;
  readonly boxes: readonly string[];
  /** Responder graph edges (research 05 s2.3). */
  readonly adjacency: readonly (readonly [string, string])[];
  readonly swapAfter: readonly string[];
  readonly firstEligibleAtStart: FactionId;
  readonly passIncome: Readonly<Record<FactionId, number>>;
  readonly propagandaPhases: readonly string[];
}

/** A parameters.yaml value (04 s4.5). */
export type ParamValue = number | string | readonly (number | string)[];

export interface Ruleset {
  readonly packageHash: string;
  readonly rulesetVersion: string;
  readonly factions: readonly RulesetFaction[];
  readonly pieces: readonly RulesetPiece[];
  readonly spaces: readonly RulesetSpace[];
  readonly tracks: readonly RulesetTrack[];
  readonly markers: readonly RulesetMarker[];
  readonly stacking: readonly RulesetStacking[];
  /** Highest level magnitude: ±levelRange from Neutral (DEC-39). 0 without supportLevels. */
  readonly levelRange: number;
  /** parameters.yaml by ID. Null: an entry with no value (only non-tune entries, V-PARAM). Read with param(). */
  readonly parameters: Readonly<Record<string, ParamValue | null>>;
  readonly victory: RulesetVictory;
  readonly sequence: RulesetSequence;
  /** Marker types that a harmCount term counts. Their empty supply warns (PA-09). */
  readonly harmMarkers: readonly MarkerTypeId[];
  /** Map links, both ways implied (04 s4.3). */
  readonly links: readonly { readonly a: SpaceId; readonly b: SpaceId; readonly kind: "land" | "external" }[];
  /** Cards by ID (04 s4.8). */
  readonly cards: Readonly<Record<CardId, Card>>;
  /** Scenarios by ID (04 s4.10). */
  readonly scenarios: Readonly<Record<string, RulesetScenario>>;
}

/** One space of a scenario setup. Faces are resolved: a bare count is on the placedAs face (DEC-40). */
export interface ScenarioSpace {
  /** Signed steps from Neutral. Null: the scenario sets no level. */
  readonly level: number | null;
  readonly pieces: Readonly<Record<PieceTypeId, FaceCounts>>;
  readonly markers: Readonly<Record<MarkerTypeId, FaceCounts>>;
}

/** The scenario fields start reads (05 s1 item 1, DEC-44). */
export interface RulesetScenario {
  /** Propaganda round that ends the game. */
  readonly finalRound: number;
  /** Event cards per pile. Null: parameter `deck.pileSize`. */
  readonly pileSize: number | null;
  readonly propagandaLast: boolean;
  readonly excludedCards: readonly CardId[];
  /** Pivotal hands per faction. Null: the faction default (factions.yaml). */
  readonly pivotals: Readonly<Record<FactionId, readonly CardId[]>> | null;
  readonly options: Readonly<Record<string, string | number>>;
  /** Designer test scenario, not research (04 s4.10): its result is "not comparable". */
  readonly testOnly: boolean;
  /** Scenario-scoped validation errors (V-ENCODE, V-CARDS). Not empty: the scenario cannot start (DEC-51). */
  readonly blockedBy: readonly string[];
  /** Campaigns in play order. The game starts in the first. */
  readonly campaigns: readonly string[];
  readonly tracks: Readonly<Record<TrackId, number | string>>;
  readonly spaces: Readonly<Record<SpaceId, ScenarioSpace>>;
  /** A piece type not listed has 0 in that pool (04 s4.10). */
  readonly available: Readonly<Record<PieceTypeId, number>>;
  readonly outOfPlay: Readonly<Record<PieceTypeId, number>>;
  readonly flags: Readonly<Record<string, boolean>>;
  readonly thresholds: Readonly<Record<FactionId, number>>;
}

// Game state (05 s2). Derived values are never stored here.

/** Count per face. Every face of the type has a key, zero included. */
export type FaceCounts = Readonly<Record<string, number>>;

export interface SpaceState {
  /** Every piece type of the ruleset, by flip state. */
  readonly pieces: Readonly<Record<PieceTypeId, FaceCounts>>;
  /** Signed steps from Neutral: positive toward Support. Null: no support scale. */
  readonly level: number | null;
  /** Every marker type of the ruleset, by side. */
  readonly markers: Readonly<Record<MarkerTypeId, FaceCounts>>;
}

export interface Modifier {
  readonly id: string;
  readonly sourceCard: CardId;
  readonly duration: "game" | "untilReset";
  readonly params: JsonObject;
}

export interface HiddenMarker {
  readonly marker: MarkerTypeId;
  readonly space: SpaceId;
  /** Engine stateSeq at placement. The store maps it to its action ID. */
  readonly placedAtSeq: number;
}

export interface Decision {
  /** Saved operation after a stochastic SA invalidates its planned Op (DEC-54). */
  readonly resume?: { readonly kind: "operation"; readonly op: string; readonly box: string };
  readonly id: string;
  readonly faction: FactionId;
  readonly prompt: string;
  readonly answers: readonly JsonValue[];
  readonly ruleRef: RuleRef;
}

export interface GameResult {
  readonly winner: FactionId | null;
  readonly reason: string;
  readonly labels: readonly string[];
  /** 09 s6 record sheet, computed at game end. */
  readonly recordSheet: JsonObject;
}

export interface GameState {
  readonly meta: {
    readonly packageHash: string;
    readonly rulesetVersion: string;
    readonly scenarioId: string;
    readonly seed: number;
    readonly stateSeq: number;
  };
  readonly rng: RngState;
  readonly turn: {
    readonly campaign: string | null;
    readonly propagandaRound: number;
    readonly cardIndex: number;
    readonly phase: string;
    readonly step: number;
  };
  readonly deck: {
    readonly piles: readonly (readonly CardId[])[];
    readonly currentCard: CardId | null;
    readonly played: readonly CardId[];
    readonly setAside: readonly CardId[];
  };
  /** Pivotal cards per player faction. */
  readonly hands: Readonly<Record<FactionId, readonly CardId[]>>;
  readonly initiative: {
    /** Cylinder box per player faction. Null until the sequence model places it. */
    readonly boxes: Readonly<Record<FactionId, string | null>>;
    readonly firstEligible: FactionId | null;
    readonly secondEligible: FactionId | null;
    readonly actedThisCard: readonly FactionId[];
  };
  readonly spaces: Readonly<Record<SpaceId, SpaceState>>;
  readonly pools: Readonly<Record<PieceTypeId, { readonly available: number; readonly outOfPlay: number }>>;
  /** Available count per marker type. */
  readonly markerPools: Readonly<Record<MarkerTypeId, number>>;
  /** Numeric tracks hold a number. Ordinal tracks hold a step ID. */
  readonly tracks: Readonly<Record<TrackId, number | string>>;
  readonly flags: Readonly<Record<string, boolean>>;
  readonly modifiers: readonly Modifier[];
  readonly hidden: readonly HiddenMarker[];
  readonly pending: Decision | null;
  /** Per-game counters needed by rules. */
  readonly history: Readonly<Record<string, number>>;
  readonly ended: GameResult | null;
}

// Derived view (05 s1 item 5, s9 item 1). Recomputed by derive, never stored in state.

export interface DerivedView {
  /** Controlling faction per space. Null: no Control. */
  readonly control: Readonly<Record<SpaceId, FactionId | null>>;
  /** Named totals, for example Total Support. */
  readonly totals: Readonly<Record<string, number>>;
  readonly scores: Readonly<Record<FactionId, number>>;
  readonly harm: Readonly<Record<FactionId, number>>;
  /** Score minus the scenario threshold, for each faction with a threshold. */
  readonly margins: Readonly<Record<FactionId, number>>;
}

// Commands (05 s3).

export interface SpecialActivityPlan {
  readonly action: string;
  readonly locations: readonly string[];
  readonly perLocation: Readonly<Record<string, JsonObject>>;
  readonly timing: "before" | "after";
}

export interface SubAction {
  readonly action: string;
  readonly space: SpaceId;
  readonly params: JsonObject;
}

export interface ActionPlan {
  readonly op: string;
  /** Ordered space or box IDs. */
  readonly locations: readonly string[];
  readonly perLocation: Readonly<Record<string, JsonObject>>;
  readonly sa: SpecialActivityPlan | null;
  readonly subActions: readonly SubAction[];
}

export type Command =
  | { readonly type: "PlayPivotal"; readonly faction: FactionId; readonly card: CardId }
  | { readonly type: "ChooseEvent"; readonly faction: FactionId; readonly side: "unshaded" | "shaded" }
  | { readonly type: "ChooseOperation"; readonly faction: FactionId; readonly box: string; readonly plan: ActionPlan }
  | { readonly type: "Pass"; readonly faction: FactionId }
  | { readonly type: "DeclareCeasefire"; readonly faction: FactionId }
  | { readonly type: "ResolveDecision"; readonly decisionId: string; readonly answer: JsonValue }
  | { readonly type: "PropagandaChoice"; readonly phase: string; readonly choice: JsonValue }
  | { readonly type: "Advance" };

/** Any command the engine receives. A handler checks its own payload: commands come from outside. */
export interface AnyCommand {
  readonly type: string;
  readonly [key: string]: unknown;
}

// Validation and transitions (05 s1, s4).

export interface Violation {
  readonly code: string;
  readonly message: string;
  readonly ruleRef: RuleRef | null;
  /** Space or box ID the violation is about. Null: the whole command. */
  readonly location: string | null;
  /** Set when the command lacks an answer: the question to ask next (DEC-51). */
  readonly question?: Question;
}

/** A choice the executing faction must make (PA-01). The answer goes in the command's `answers`. */
export interface Question {
  readonly kind: "option" | "count" | "spaces" | "plan";
  readonly prompt: string;
  /** Option labels, or space IDs that may be picked. Empty for count and plan. */
  readonly options: readonly string[];
  readonly min: number;
  readonly max: number;
  /** Plan questions: the free action to plan, and the SA it carries, so the UI can build it. */
  readonly action?: string;
  readonly sa?: string;
  /** Count questions inside a per-space effect: the space the count is for. */
  readonly space?: string;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly violations: readonly Violation[];
  /** Legal, but worth a note: provisional rule, ceasefire breach (05 s4). */
  readonly warnings: readonly Violation[];
  /** Deterministic effects the command will apply. Empty when not ok. */
  readonly preview: { readonly effects: readonly Effect[] };
}

export interface Transition {
  readonly state: GameState;
  /** canonicalHash of `state`. */
  readonly stateHash: string;
  readonly logEntries: readonly LogEntry[];
  readonly pending: Decision | null;
}

/** `apply` result: a transition, or a rejection with no new state (05 s1 rule 3). */
export type ApplyResult =
  | { readonly ok: true; readonly validation: ValidationResult; readonly transition: Transition }
  | { readonly ok: false; readonly validation: ValidationResult };

/** Engine handler for one command type. Pure: it reads state and returns violations or effects. */
export interface CommandHandler {
  readonly ruleRef: RuleRef;
  check(ruleset: Ruleset, state: GameState, command: AnyCommand): readonly Violation[];
  /** Effects of a command that passed `check`. Used when the handler has no `execute`. */
  resolve?(ruleset: Ruleset, state: GameState, command: AnyCommand): readonly Effect[];
  /** Full resolution on the resolution context (DEC-50). The preview is its effects up to the first die roll. */
  execute?(ctx: Exec, command: AnyCommand): void;
  /** Legal but worth a note before confirm, such as a ceasefire breach (05 s4 item 6). Called only when `check` passes. */
  warnings?(ruleset: Ruleset, state: GameState, command: AnyCommand): readonly Violation[];
}

// Effects: core primitives (04 s5; 03 s6.1 items 4 to 6). Locations and counts are
// resolved before core applies them. Card-level primitives (choice, forEachSpace) come in P2-05.

interface EffectSource {
  readonly ruleRef: RuleRef;
  readonly assumptionRef: AssumptionRef | null;
}

/** One map source for a placement that Available cannot cover (DEC-107). `state` null: every face, in order. */
export interface PieceSource {
  readonly space: SpaceId;
  readonly state: string | null;
  readonly count: number;
}

export type Effect = EffectSource &
  (
    | {
        readonly type: "placePieces";
        readonly piece: PieceTypeId;
        readonly count: number;
        readonly space: SpaceId;
        /** Null: the piece's default placement face (05 s7). */
        readonly state: string | null;
        /** DEC-107: map pieces to take for the part of `count` that Available cannot cover, in order. */
        readonly takeFrom?: readonly PieceSource[];
      }
    | {
        readonly type: "removePieces";
        readonly piece: PieceTypeId;
        readonly state: string | null;
        readonly count: number;
        readonly space: SpaceId;
        readonly to: "available" | "outOfPlay";
      }
    | {
        readonly type: "movePieces";
        readonly piece: PieceTypeId;
        readonly state: string | null;
        /** Face on arrival. Null: pieces keep their face. */
        readonly toState: string | null;
        readonly count: number;
        readonly from: SpaceId;
        readonly to: SpaceId;
      }
    | {
        readonly type: "setPieceState";
        readonly piece: PieceTypeId;
        readonly space: SpaceId;
        readonly from: string;
        readonly to: string;
        readonly count: number | "all";
      }
    | {
        readonly type: "transferPool";
        readonly piece: PieceTypeId;
        readonly from: "available" | "outOfPlay";
        readonly to: "available" | "outOfPlay";
        readonly count: number | "all";
      }
    | { readonly type: "adjustTrack"; readonly track: TrackId; readonly delta: number }
    | {
        readonly type: "setTrack";
        readonly track: TrackId;
        readonly value: number | string;
        readonly ifEquals: number | string | null;
      }
    | {
        readonly type: "stepOrdinal";
        readonly track: TrackId;
        readonly direction: "next" | "previous";
        readonly steps: number;
      }
    | { readonly type: "placeMarker"; readonly marker: MarkerTypeId; readonly space: SpaceId; readonly side: string }
    | { readonly type: "removeMarker"; readonly marker: MarkerTypeId; readonly space: SpaceId; readonly side: string }
    | { readonly type: "flipMarker"; readonly marker: MarkerTypeId; readonly space: SpaceId; readonly side: string }
    | { readonly type: "setFlag"; readonly flag: string; readonly value: boolean }
    | {
        readonly type: "shiftLevel";
        readonly space: SpaceId;
        readonly direction: "support" | "opposition" | "neutral";
        readonly steps: number;
      }
  );

// Cards (04 s4.8, s5; P2-05). Card effects are authored in the package and resolved by the event
// runner (P2-09), which turns each into core effects. `count` may be `{min, max}`: the executing
// faction picks the number (PA-01, DEC-41).

export type CountSpec = number | { readonly min: number; readonly max: number };

export type CardEffect =
  | { readonly type: "addModifier"; readonly id: string; readonly duration: "game" | "untilReset"; readonly params: JsonObject }
  | { readonly type: "placePieces"; readonly piece: PieceTypeId; readonly count: CountSpec; readonly space: SpaceRef; readonly state: string | null }
  | {
      readonly type: "removePieces";
      readonly piece: PieceTypeId;
      readonly state: string | null;
      readonly count: CountSpec;
      readonly space: SpaceRef;
      readonly to: "available" | "outOfPlay";
    }
  | {
      readonly type: "movePieces";
      readonly piece: PieceTypeId;
      readonly state: string | null;
      readonly toState: string | null;
      readonly count: CountSpec;
      readonly from: SpaceRef;
      readonly to: SpaceRef;
    }
  | { readonly type: "setPieceState"; readonly piece: PieceTypeId; readonly space: SpaceRef; readonly from: string; readonly to: string; readonly count: number | "all" }
  | { readonly type: "transferPool"; readonly piece: PieceTypeId; readonly from: "available" | "outOfPlay"; readonly to: "available" | "outOfPlay"; readonly count: number | "all" }
  | { readonly type: "adjustTrack"; readonly track: TrackId; readonly delta: number }
  | { readonly type: "setTrack"; readonly track: TrackId; readonly value: number | string; readonly ifEquals: number | string | null }
  | { readonly type: "stepOrdinal"; readonly track: TrackId; readonly direction: "next" | "previous"; readonly steps: number }
  | { readonly type: "placeMarker" | "removeMarker" | "flipMarker"; readonly marker: MarkerTypeId; readonly space: SpaceRef; readonly side: string | null }
  | { readonly type: "setFlag"; readonly flag: string; readonly value: boolean }
  | { readonly type: "shiftLevel"; readonly space: SpaceRef; readonly direction: "support" | "opposition" | "neutral"; readonly steps: number }
  /** The executing faction picks one option (PA-01). */
  | { readonly type: "choice"; readonly options: readonly { readonly label: string; readonly effects: readonly CardEffect[] }[] }
  | { readonly type: "conditional"; readonly if: SpaceCondition; readonly then: readonly CardEffect[]; readonly else: readonly CardEffect[] }
  /** Pick `min` to `max` spaces that match `where`; run `effects` once per pick with `selected` set. */
  | { readonly type: "forEachSpace"; readonly all?: boolean; readonly where: SpaceCondition; readonly min: number; readonly max: number; readonly effects: readonly CardEffect[] }
  /** Pick individual on-map pieces; repeated space picks are limited by the original inventory. */
  | {readonly type: "forEachPiece"; readonly piece: PieceTypeId; readonly state: string | null; readonly where: SpaceCondition; readonly min: number; readonly max: number; readonly effects: readonly CardEffect[]}
  /** A free Operation or Special Activity (05 s5 item 4). `constraints` are read by the action handler. */
  | { readonly type: "freeAction"; readonly action: string; readonly constraints: JsonObject }
  /** A named rule procedure, such as Legal Politics lines 3 and 4 (`coin/procedures.ts`). */
  | { readonly type: "procedure"; readonly id: string }
  /** A log line with approved player-facing text (docs/prototype/31 s6.3). */
  | { readonly type: "note"; readonly text: string };

export interface CardSide {
  readonly text: string;
  readonly owner: FactionId | null;
  readonly effects: readonly CardEffect[];
  /** The side only blocks the other side (research 08 s7). */
  readonly blockOnly: boolean;
  /** Factions that may execute the side; null: both (05 s5 item 1). */
  readonly executors: readonly FactionId[] | null;
}

export interface Card {
  readonly id: CardId;
  readonly campaign: string;
  readonly title: string;
  /** Editorial context line for print and display. No rule reads it (DEC-108). Null: none. */
  readonly flavor: string | null;
  readonly type: "event" | "capability" | "momentum" | "pivotal" | "propaganda";
  readonly mandatory: boolean;
  readonly deckEligible: boolean;
  /** Applied on reveal, whether or not anyone executes the Event (research 05 s5 item 7). */
  readonly always: readonly CardEffect[];
  /** Pivotal board precondition with its approved text (05 s4 step 2). Null: none. */
  readonly precondition: { readonly text: string; readonly if: SpaceCondition } | null;
  readonly unshaded: CardSide | null;
  readonly shaded: CardSide | null;
  /** Cards this card must follow in a pile (research 08 s8). */
  readonly chainAfter: readonly CardId[];
  readonly encoded: boolean;
}

// Log entries (05 s10). The store adds entryId and action ID (06 s2, s3.6).

export type LogKind =
  | "CardRevealed"
  | "ChoiceMade"
  | "ValidationPassed"
  | "CostPaid"
  | "EffectApplied"
  | "EffectSkipped"
  | "DieRolled"
  | "DecisionOpened"
  | "DecisionAnswered"
  | "ControlChanged"
  | "EligibilityChanged"
  | "PhaseStarted"
  | "PhaseEnded"
  | "ScoreCheck"
  | "GameEnded"
  | "StopRuleFlag"
  /** A card `note` effect: approved player-facing text. */
  | "CardNote"
  /** One per Propaganda round: the research 12 s4 per-round logging sheet fields (DEC-34). */
  | "RoundMetrics"
  /** Written by the store on undo (06 s6), never by the engine. */
  | "Undo";

export interface LogEntry {
  readonly kind: LogKind;
  /** stateSeq of the state the entry belongs to. */
  readonly stateSeq: number;
  readonly ruleRef: RuleRef | null;
  readonly assumptionRef: AssumptionRef | null;
  readonly data: JsonObject;
}
