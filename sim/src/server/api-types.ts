// Engine types the UI reads through the API (03 s5: the UI imports server and service types only).
export type { AnyCommand, Card, DerivedView, GameState, JsonValue, Question, Ruleset, ValidationResult, Violation } from "../engine/core/types.ts";
export type { RallyOption } from "../engine/coin/ops/pkk/rally.ts";
export type { RallyOptionFlag, RallyOptionsResult, RallySpaceOptions, RallyStrip } from "../engine/coin/ops/pkk/rally-options.ts";

export type CommandValidation = import("../engine/core/types.ts").ValidationResult & {
  readonly rallyAgitation?: Readonly<Record<string, import("./view.ts").AgitationControls>>;
  /** Rally legal options, place limits, plan-wide errors and the Resource strip (plan 48 Phase 2, R21). */
  readonly rallyOptions?: import("../engine/coin/ops/pkk/rally-options.ts").RallyOptionsResult;
};
