// Engine entry points (05 s1): start, validate and apply. Pure: no I/O, and the caller stores
// the result. Command handlers are passed in, so a test-only command such as AdjustTrackDebug
// never ships in production (11 P1-10). Production handlers: coin/handlers.ts.
import { control } from "./coin/derive.ts";
import { AnswerNeeded } from "./coin/events.ts";
import { APP_FAULT } from "./coin/say.ts";
import { startState } from "./coin/setup.ts";
import { afterCommand } from "./coin/turn.ts";
import { canonicalHash } from "./core/canonical.ts";
import { createExec, PreviewStop, type ResolutionStep } from "./core/exec.ts";
import { logEntry } from "./core/log.ts";
import { own } from "./core/state.ts";
import type {
  AnyCommand,
  ApplyResult,
  CommandHandler,
  Effect,
  GameState,
  LogEntry,
  Ruleset,
  Transition,
  ValidationResult,
  Violation,
} from "./core/types.ts";

export interface Engine {
  start(ruleset: Ruleset, scenarioId: string, seed: number): Transition;
  validate(ruleset: Ruleset, state: GameState, command: AnyCommand): ValidationResult;
  apply(ruleset: Ruleset, state: GameState, command: AnyCommand, capture?: (step: ResolutionStep) => void): ApplyResult;
  /**
   * The board at the open question of `command`: the state after the effects of its answers so
   * far. Null when the command asks no question, or when the question opens after a random result
   * (the board there would show that result). For planning the next answer (bots, 19 s5).
   */
  questionState(ruleset: Ruleset, state: GameState, command: AnyCommand): GameState | null;
}

function transition(state: GameState, logEntries: readonly LogEntry[]): Transition {
  return { state, stateHash: canonicalHash(state), logEntries, pending: state.pending };
}

/** One ControlChanged entry per space whose Control differs (05 s5.1 item 4). */
function controlChanges(ruleset: Ruleset, before: GameState, after: GameState): LogEntry[] {
  const was = control(ruleset, before);
  const now = control(ruleset, after);
  /** Pieces that decide Control now, per faction, so the log can show why it changed (rules 1.5). */
  const pieces = (id: string): Record<string, number> => {
    const out: Record<string, number> = Object.fromEntries(ruleset.factions.map((f) => [f.id, 0]));
    for (const p of ruleset.pieces) if (p.countsForControl) out[p.faction] = (out[p.faction] ?? 0) + Object.values(after.spaces[id]?.pieces[p.id] ?? {}).reduce((sum, n) => sum + n, 0);
    return out;
  };
  return ruleset.spaces.flatMap(({ id }) => {
    const from = was[id] ?? null;
    const to = now[id] ?? null;
    return from === to ? [] : [logEntry(after, "ControlChanged", { space: id, before: from, after: to, pieces: pieces(id) }, "coin.control")];
  });
}

/** Effects a valid command applies, up to its first die roll (05 s4 preview). `random`: a roll stopped it. */
function previewEffects(ruleset: Ruleset, state: GameState, handler: CommandHandler, command: AnyCommand): { readonly effects: readonly Effect[]; readonly random: boolean } {
  if (handler.execute === undefined) return { effects: handler.resolve?.(ruleset, state, command) ?? [], random: false };
  const ctx = createExec(ruleset, state, true);
  try {
    handler.execute(ctx, command);
  } catch (e) {
    if (!(e instanceof PreviewStop)) throw e;
    return { effects: ctx.effects, random: true };
  }
  return { effects: ctx.effects, random: false };
}

/**
 * A question or refused answer that opens only after a random result (DK-079, DK-080 shaded).
 * The dry run draws from the state's own RNG, so `apply` meets the same result. Only the
 * violation leaves the run; its effects stay out of the preview.
 */
function lateViolation(ruleset: Ruleset, state: GameState, handler: CommandHandler, command: AnyCommand): Violation | null {
  if (handler.execute === undefined) return null;
  try {
    handler.execute(createExec(ruleset, state), command);
  } catch (e) {
    if (e instanceof AnswerNeeded) return e.violation;
    throw e;
  }
  return null;
}

export function createEngine(handlers: Readonly<Record<string, CommandHandler>>): Engine {
  const handlerFor = (type: string): CommandHandler | undefined => own(handlers, type);

  function validate(ruleset: Ruleset, state: GameState, command: AnyCommand): ValidationResult {
    const handler = handlerFor(command.type);
    if (handler === undefined) {
      const violation = { code: "unknownCommand", message: `The app sent an action that the game does not have. ${APP_FAULT}`, ruleRef: null, location: null };
      return { ok: false, violations: [violation], warnings: [], preview: { effects: [] } };
    }
    const violations = handler.check(ruleset, state, command);
    const refuse = (list: readonly Violation[]): ValidationResult => ({ ok: false, violations: list, warnings: [], preview: { effects: [] } });
    if (violations.length > 0) return refuse(violations);
    const preview = previewEffects(ruleset, state, handler, command);
    const late = preview.random ? lateViolation(ruleset, state, handler, command) : null;
    if (late !== null) return refuse([late]);
    return { ok: true, violations, warnings: handler.warnings?.(ruleset, state, command) ?? [], preview: { effects: preview.effects } };
  }

  return {
    questionState(ruleset, state, command) {
      const handler = handlerFor(command.type);
      if (handler?.execute === undefined || handler.check(ruleset, state, command)[0]?.code !== "needsAnswer") return null;
      // The same dry run as the handler's check: it stops at the question, with the earlier effects applied.
      const ctx = createExec(ruleset, state, true);
      try {
        handler.execute(ctx, command);
      } catch (e) {
        if (e instanceof AnswerNeeded) return ctx.state;
        if (!(e instanceof PreviewStop)) throw e;
      }
      return null;
    },
    start(ruleset, scenarioId, seed) {
      const state = startState(ruleset, scenarioId, seed);
      return transition(state, [logEntry(state, "PhaseStarted", { phase: state.turn.phase, scenario: scenarioId })]);
    },
    validate,
    /** Validate first; an invalid command changes nothing (05 s1 rule 3). The new state gets the next stateSeq. */
    apply(ruleset, state, command, capture) {
      const validation = validate(ruleset, state, command);
      const handler = handlerFor(command.type);
      if (!validation.ok || handler === undefined) return { ok: false, validation };
      const ctx = createExec(ruleset, { ...state, meta: { ...state.meta, stateSeq: state.meta.stateSeq + 1 } }, false, capture);
      ctx.log("ValidationPassed", { command: command.type }, handler.ruleRef);
      ctx.review(command.type, () => {
        if (handler.execute === undefined) ctx.apply(...(handler.resolve?.(ruleset, state, command) ?? []));
        else handler.execute(ctx, command);
      });
      afterCommand(ctx);
      const logEntries = [...ctx.entries, ...controlChanges(ruleset, state, ctx.state)];
      return { ok: true, validation, transition: transition(ctx.state, logEntries) };
    },
  };
}
