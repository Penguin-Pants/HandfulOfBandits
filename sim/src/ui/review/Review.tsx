// Feedback review (07 s7; 11 P2-17, P4-01): notes across sessions, filters including the ruleset
// version, plain substring search, saved filters in the browser (owner decision, P4-01), bulk status
// and open the state a note links to.
import { useEffect, useState } from "react";
import { words } from "../common/names.ts";
import { errorText, type Api, type ReviewRow } from "../api.ts";

/** Filter fields: the query name, its label and, for a fixed set, the choices. */
const ABOUT: Readonly<Record<string, string>> = { executed: "An action", proposed: "A plan", decision: "A decision", state: "The board", session: "The whole game", debrief: "After the game" };
const STATUS: Readonly<Record<string, string>> = { open: "Open", addressed: "Addressed", wontfix: "Won't fix" };
const FILTERS: readonly { readonly key: string; readonly label: string; readonly choices?: Readonly<Record<string, string>> }[] = [
  { key: "q", label: "Words in the note" }, { key: "session", label: "Game" }, { key: "faction", label: "Faction", choices: { state: "State", pkk: "PKK" } },
  { key: "card", label: "Card" }, { key: "space", label: "Space" }, { key: "category", label: "Category" }, { key: "anchor", label: "Note about", choices: ABOUT },
  { key: "status", label: "Status", choices: STATUS }, { key: "rulesetVersion", label: "Rules version" }, { key: "version", label: "App version" },
];
const STATUSES = [["open", "Mark open"], ["addressed", "Mark addressed"], ["wontfix", "Mark won't fix"]] as const;
const SAVED_KEY = "hob.review.savedFilters";

type Filter = Record<string, string>;

function loadSaved(): Record<string, Filter> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "{}") as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, Filter>) : {};
  } catch {
    return {};
  }
}

function storeSaved(saved: Record<string, Filter>): void {
  localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
}

export interface ReviewProps {
  readonly api: Api;
  readonly onOpenState: (sessionId: string, hash: string) => void;
}

export function Review({ api, onOpenState }: ReviewProps) {
  const [filter, setFilter] = useState<Filter>({});
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, Filter>>(loadSaved);
  const [name, setName] = useState("");
  const query = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== ""));
  const key = JSON.stringify(query);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    setRows([]);
    setSelected(new Set());
    void api.review(JSON.parse(key) as Filter).then((next) => {
      if (!current) return;
      setRows(next);
      setLoading(false);
    }, (e: unknown) => {
      if (!current) return;
      setError(`The notes did not load. ${errorText(e)}`);
      setLoading(false);
    });
    return () => { current = false; };
  }, [api, key, reload]);

  const updateSaved = (next: Record<string, Filter>): void => {
    storeSaved(next);
    setSaved(next);
  };
  const toggle = (id: string): void => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };
  const all = rows.length > 0 && rows.every((r) => selected.has(r.annotationId));

  return (
    <div className="screen coin-theme" aria-label="Feedback review">
      <h1 className="coin-title">Feedback review</h1>
      <div className="row">
        {FILTERS.map(({ key: f, label, choices }) => (
          <label key={f}>
            {label}{" "}
            {choices === undefined
              ? <input size={10} value={filter[f] ?? ""} onChange={(e) => { setFilter({ ...filter, [f]: e.target.value }); }} />
              : <select value={filter[f] ?? ""} onChange={(e) => { setFilter({ ...filter, [f]: e.target.value }); }}>
                <option value="">Any</option>
                {Object.entries(choices).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>}
          </label>
        ))}
      </div>
      <div className="row" aria-label="Saved filters">
        <label>
          Filter name <input size={14} value={name} onChange={(e) => { setName(e.target.value); }} />
        </label>
        <button type="button" disabled={name.trim() === ""} onClick={() => { updateSaved({ ...saved, [name.trim()]: query }); setName(""); }}>
          Save filter
        </button>
        {Object.entries(saved).map(([n, f]) => (
          <span key={n}>
            <button type="button" onClick={() => { setFilter(f); }}>{n}</button>
            <button type="button" aria-label={`Delete ${n}`} onClick={() => { updateSaved(Object.fromEntries(Object.entries(saved).filter(([k]) => k !== n))); }}>×</button>
          </span>
        ))}
      </div>
      {error !== null && <div><p role="alert">{error}</p><button type="button" onClick={() => { setReload((n) => n + 1); }}>Retry</button></div>}
      {loading && <p role="status">Loading notes…</p>}
      <div className="row" aria-label="Bulk status">
        {STATUSES.map(([status, label]) => (
          <button key={status} type="button" disabled={loading || selected.size === 0} onClick={() => { void api.setNoteStatus([...selected], status).then(() => { setReload(reload + 1); }, (e: unknown) => { setError(`The status of the notes did not change. ${errorText(e)}`); }); }}>
            {label}
          </button>
        ))}
        <span className="muted">{selected.size} selected</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>
              <input type="checkbox" aria-label="Select all" checked={all} onChange={() => { setSelected(all ? new Set() : new Set(rows.map((r) => r.annotationId))); }} />
            </th>
            <th>Time</th>
            <th>Game</th>
            <th>App version</th>
            <th>Rules version</th>
            <th>Note about</th>
            <th>Faction</th>
            <th>Card</th>
            <th>Spaces</th>
            <th>Categories</th>
            <th>Note</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.annotationId}>
              <td>
                <input type="checkbox" aria-label={`Select ${r.text.split("\n")[0] ?? ""}`} checked={selected.has(r.annotationId)} onChange={() => { toggle(r.annotationId); }} />
              </td>
              <td>{new Date(r.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</td>
              <td>{r.sessionName}</td>
              <td>{r.version}</td>
              <td>{r.rulesetVersion}</td>
              <td>{ABOUT[r.anchor] ?? words(r.anchor)}</td>
              <td>{r.faction === null ? "" : words(r.faction)}</td>
              <td>{r.cardTitle ?? ""}</td>
              <td>{r.spaceNames.join(", ")}</td>
              <td>{r.categoryNames.join(", ")}</td>
              <td>
                {r.stateHash === null ? (
                  r.text.split("\n")[0]
                ) : (
                  <button type="button" onClick={() => { if (r.stateHash !== null) onOpenState(r.sessionId, r.stateHash); }}>
                    {r.text.split("\n")[0]}
                  </button>
                )}
              </td>
              <td>{STATUS[r.status] ?? words(r.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!loading && error === null && rows.length === 0 && <p className="muted">No notes match.</p>}
    </div>
  );
}
