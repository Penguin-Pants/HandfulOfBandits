// Plain log lines for one action, each with its printed rule in a tooltip (R1, R7). With a `onRule`
// lookup, a line that has a rule also gets a button that opens the printed rule or the card text.
import { useState } from "react";
import type { BoardView, HistoryItem, PrintedRule } from "../api.ts";
import { Tip } from "../common/Tip.tsx";
import { plainLines } from "./plain.ts";
import { RuleText } from "./RuleText.tsx";

export function LogLines({ item, view, playerOnly, limit, onRule }: { readonly item: HistoryItem; readonly view: BoardView; readonly playerOnly: boolean; readonly limit?: number; readonly onRule?: (key: string) => Promise<PrintedRule> }) {
  const [open, setOpen] = useState<string | null>(null);
  const lines = plainLines(item.entries, view, item.action.faction, playerOnly).slice(0, limit);
  return (
    <ul>
      {lines.map((l) => (
        <li key={l.id}>
          <Tip text={[l.rule === null ? null : `${l.rule.label}.`, l.note].filter((t) => t !== null).join(" ") || null}>
            <span className="log-line" tabIndex={l.rule === null && l.note === null ? undefined : 0}>
              {l.text}
            </span>
          </Tip>
          {onRule !== undefined && l.rule !== null && (
            <>
              {" "}
              <button type="button" aria-label={`Rule text for ${l.rule.label}`} aria-expanded={open === l.id} onClick={() => { setOpen(open === l.id ? null : l.id); }}>
                Rule
              </button>
              {open === l.id && <RuleText rule={l.rule.key} lookup={onRule} />}
              {open === l.id && l.note !== null && <p className="muted">{l.note}</p>}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
