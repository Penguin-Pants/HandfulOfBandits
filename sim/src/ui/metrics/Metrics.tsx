// Metrics review (11 P4-03; 06 s3.12, s4): one row per session and Propaganda round, columns grouped
// by research 12 s4 logging sheet item. No charts (07 s7). Checked sessions limit the table and the
// CSV download; none checked means every session.
import { useEffect, useState } from "react";
import { Download } from "../common/Download.tsx";
import { words } from "../common/names.ts";
import { errorText, metricsQuery, type Api, type MetricsCell, type MetricsTable, type SessionRow } from "../api.ts";

/** Column groups by logging sheet item (research 12 s4), in words. */
const GROUPS: Readonly<Record<number, string>> = {
  6: "Resources and standing", 7: "Emergency Rule", 8: "Hosts and Leadership", 9: "Legal politics", 10: "Ceasefire", 11: "Harm and markers", 12: "Victory", 13: "Your answer", 14: "Actions", 15: "Pieces left to place",
};

/** A stored value in words: "martialLaw" as "Martial Law", "pkk.attack 2; pkk.rally 1" as "PKK Attack 2, PKK Rally 1". */
function valueText(key: string, value: MetricsCell | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number" || /^-?\d/.test(value)) return String(value);
  if (key === "action_use") return value.split("; ").filter((x) => x !== "").map((use) => { const [id = "", n = ""] = use.split(" "); return `${words(id)} ${n}`; }).join(", ");
  if (key === "legal_politics_signal") return value === "y" ? "Yes" : "No";
  if (key === "campaign") return value;
  return words(value);
}

export function Metrics({ api }: { readonly api: Api }) {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [checked, setChecked] = useState<readonly string[]>([]);
  const [table, setTable] = useState<MetricsTable>({ columns: [], rows: [] });
  const key = checked.join(",");
  const [error, setError] = useState<string | null>(null);
  const failed = (e: unknown): void => { setError(`The metrics did not load. ${errorText(e)}`); };
  useEffect(() => { api.sessions().then(setSessions, failed); }, [api]);
  useEffect(() => {
    // A response for a superseded selection must not replace the current table.
    let current = true;
    setError(null);
    api.metrics(key === "" ? [] : key.split(",")).then((next) => { if (current) setTable(next); }, (e: unknown) => { if (current) failed(e); });
    return () => { current = false; };
  }, [api, key]);
  const names = new Map(sessions.map((s) => [s.session_id, s.name]));
  /** A game that was undone and played again has several versions, in the order they first appear. */
  const versions = new Map<string, string[]>();
  for (const row of table.rows) {
    const id = String(row["session_id"]);
    const known = versions.get(id) ?? [];
    if (!known.includes(String(row["branch_id"]))) versions.set(id, [...known, String(row["branch_id"])]);
  }
  const shown = (key: string, row: Readonly<Record<string, MetricsCell>>): string => {
    const id = String(row["session_id"]);
    if (key === "session_id") return names.get(id) ?? "Deleted game";
    if (key === "branch_id") { const at = versions.get(id)?.indexOf(String(row["branch_id"])) ?? 0; return at <= 0 ? "Original" : `Replay ${String(at)}`; }
    return valueText(key, row[key]);
  };
  const toggle = (id: string): void => { setChecked(checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]); };
  // Consecutive columns of one sheet item share a group header.
  const groups: { item: number; span: number }[] = [];
  for (const c of table.columns) {
    const last = groups.at(-1);
    if (last?.item === c.item) last.span += 1;
    else groups.push({ item: c.item, span: 1 });
  }

  return (
    <div className="screen metrics coin-theme" aria-label="Scores per round">
      <h1 className="coin-title">Scores per round</h1>
      {error !== null && <p className="bad" role="alert">{error}</p>}
      <p className="muted">Each row shows the board at the end of one Propaganda round. Select games to compare them. With no game selected, the table shows every game.</p>
      <div className="row" aria-label="Sessions">
        {sessions.map((s) => (
          <label key={s.session_id}>
            <input type="checkbox" checked={checked.includes(s.session_id)} onChange={() => { toggle(s.session_id); }} /> {s.name}
          </label>
        ))}
        <Download href={`/api/metrics.csv${metricsQuery(checked)}`}>Download this table (spreadsheet)</Download>
      </div>
      <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {groups.map((g, i) => <th key={i} colSpan={g.span}>{GROUPS[g.item] ?? "Game"}</th>)}
          </tr>
          <tr>
            {table.columns.map((c) => <th key={c.key}>{c.key === "session_id" ? "Game" : c.key === "branch_id" ? "Version" : c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={`${String(r["session_id"])}|${String(r["branch_id"])}|${String(r["round"])}`}>
              {table.columns.map((c) => <td key={c.key}>{shown(c.key, r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {table.rows.length === 0 && <p className="muted">No Propaganda round has ended in these sessions.</p>}
    </div>
  );
}
