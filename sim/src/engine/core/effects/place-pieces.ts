// placePieces (04 s5): Available pieces onto a face. Places what supply and stacking allow (05 s7).
// DEC-103: when Available cannot cover the count, `takeFrom` names map spaces to take pieces from.
// A taken piece is logged as a move from its source to the target, so log readers show what happened.
import { logEntry } from "../log.ts";
import { SINGLE_FACE } from "../state.ts";
import type { GameState, LogEntry, Ruleset } from "../types.ts";
import { addToPool, addToSpace, checkFace, entry, find, sourceFaces, stackingRoom, type EffectOf, type EffectResult } from "./common.ts";

export function placePieces(ruleset: Ruleset, state: GameState, effect: EffectOf<"placePieces">): EffectResult {
  const piece = find(ruleset.pieces, effect.piece, "piece");
  const face = checkFace(piece.states, effect.state ?? piece.placedAs ?? SINGLE_FACE, piece.id);
  const available = state.pools[piece.id]?.available ?? 0;
  const room = stackingRoom(ruleset, state, effect.space, piece.id);
  const count = Math.min(effect.count, available, room);
  const at = { piece: piece.id, space: effect.space, face };
  const entries: LogEntry[] = [];
  let next = state;
  if (count > 0) {
    next = addToPool(addToSpace(state, effect.space, "pieces", piece.id, face, count), piece.id, "available", -count);
    entries.push(entry(state, effect, "EffectApplied", { ...at, count }));
  }
  // DEC-103: Available is spent first. A shortfall that supply caused (not stacking) comes from the sources.
  let left = effect.count - count;
  let roomLeft = room - count;
  if (left > 0 && available < effect.count) {
    for (const source of effect.takeFrom ?? []) {
      if (source.space === effect.space) continue; // DEC-103: never the target space.
      find(ruleset.spaces, source.space, "space");
      let want = Math.min(source.count, left, roomLeft);
      let present = 0;
      for (const from of sourceFaces(piece.states, source.state, piece.id)) {
        const here = next.spaces[source.space]?.pieces[piece.id]?.[from] ?? 0;
        present += here;
        const n = Math.min(want, here);
        if (n === 0) continue;
        next = addToSpace(addToSpace(next, source.space, "pieces", piece.id, from, -n), effect.space, "pieces", piece.id, face, n);
        entries.push(logEntry(state, "EffectApplied", { effect: "movePieces", piece: piece.id, from: source.space, to: effect.space, face: from, arrive: face, count: n, taken: true }, effect.ruleRef, effect.assumptionRef));
        want -= n;
        left -= n;
        roomLeft -= n;
      }
      if (want > 0 && present < source.count) entries.push(entry(state, effect, "EffectSkipped", { piece: piece.id, space: source.space, count: want, reason: "absent" }));
    }
  }
  if (left > 0) {
    const reason = available < room ? "supply" : "stacking";
    entries.push(entry(state, effect, "EffectSkipped", { ...at, count: left, reason }));
  }
  return { state: next, entries };
}
