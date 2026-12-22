// "Why?" for a bot command (audit Plan 2 S1, S4): the chosen play and the best alternatives with
// their values and value components, and the sampled line after the chosen play. Values are the
// bot's own estimates (earned margin difference plus weighted terms), not proof of the best move.
import type { AnyCommand, BoardView, BotRecord } from "../api.ts";
import { words } from "../common/names.ts";
import { botName } from "../common/players.ts";
import { PIVOTALS } from "../pivotal/cards.ts";

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** A command in plain words: "Op + SA: March in Siirt, Bitlis + Ambush", "Event (shaded)". */
export function commandText(command: AnyCommand, view: BoardView): string {
  const place = (id: string): string => view.spaces.find((s) => s.id === id)?.name ?? words(id);
  const where = (ids: unknown): string => (Array.isArray(ids) ? ids.map((x) => place(str(x))).join(", ") : "");
  const op = (id: string): string => words(id.split(".").at(-1) ?? id);
  switch (command.type) {
    case "Pass":
      return "Pass";
    case "ChooseEvent":
      return `Event (${str(command["side"]) || "unshaded"})`;
    case "DeclareCeasefire":
      return "Declare a ceasefire";
    case "PlayPivotal":
      return `Play the Pivotal Event ${PIVOTALS[str(command["card"])]?.title ?? ""}`.trimEnd();
    case "ChooseOperation": {
      const plan = (command["plan"] ?? {}) as Record<string, unknown>;
      const sa = plan["sa"] as Record<string, unknown> | null | undefined;
      const main = `${words(str(command["box"]))}: ${op(str(plan["op"]))} in ${where(plan["locations"])}`;
      return sa === null || sa === undefined ? main : `${main} + ${op(str(sa["action"]))}${Array.isArray(sa["locations"]) && sa["locations"].length > 0 ? ` in ${where(sa["locations"])}` : ""}`;
    }
    case "PropagandaChoice":
      return `${words(str(command["phase"]))} choice`;
    default:
      return words(command.type);
  }
}

/** What a bot note means for the player; null for a note that only the bot developer can use. */
function noteText(note: string): string | null {
  if (note === "single candidate") return "This was the only legal play.";
  if (note === "immediate win") return "This play wins the game.";
  if (note === "forced or sampled win") return "The bot expects that this play leads to a win.";
  if (note === "final-round exact solve") return "It is the last round, so the bot compared the final scores.";
  const lines = /^(\d+) sampled lines to (\d+) plies$/.exec(note);
  if (lines !== null) return `The bot also played ${lines[1] ?? ""} possible futures, up to ${lines[2] ?? ""} plays ahead.`;
  const part = /^(?:first pass|evaluated) (\d+)\/(\d+)/.exec(note);
  if (part !== null) return `The bot compared only ${part[1] ?? ""} of the ${part[2] ?? ""} legal plays, to save time.`;
  return null;
}

const fixed = (v: number | null): string => (v === null ? "n/a" : v.toFixed(1));

export function BotWhy({ records, view }: { readonly records: readonly BotRecord[]; readonly view: BoardView }) {
  if (records.length === 0) return null;
  return (
    <details className="bot-why" aria-label="Why the bot chose this">
      <summary>Why?</summary>
      {records.map((r) => (
        <div key={r.id}>
          <p>
            <strong>{botName(r.player)} bot</strong> compared {r.candidates} legal plays. A higher value is better for the bot. The values are estimates, not proof of the best play.
          </p>
          <ol>
            {r.review.map((c, i) => (
              <li key={c.id}>
                {i === 0 ? "Chosen: " : ""}
                {commandText(c.command, view)}, value {fixed(c.value)}
                {Object.keys(c.components).length > 0 && (
                  <span className="muted"> ({Object.entries(c.components).map(([k, v]) => `${words(k)} ${v.toFixed(1)}`).join(", ")})</span>
                )}
              </li>
            ))}
          </ol>
          {r.line !== undefined && r.line.length > 0 && (
            <p>
              What the bot expects next: {r.line.map((p) => `${words(p.faction)} ${commandText(p.command, view)}`).join(", then ")}. This is one guess, with one possible deck and die roll.
            </p>
          )}
          {r.notes.map((note) => noteText(note)).map((text) => text === null ? null : <p key={text} className="muted">{text}</p>)}
        </div>
      ))}
    </details>
  );
}
