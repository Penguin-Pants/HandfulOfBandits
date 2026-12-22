import { useEffect, useRef, useState } from "react";
import { Download } from "../common/Download.tsx";
import { errorText, type Api, type PackageSummary, type SessionRow } from "../api.ts";

const statusNames: Readonly<Record<SessionRow["status"], string>> = {
  active: "In progress", ended: "Complete", abandoned: "Abandoned", readOnly: "Read-only",
};

const formats = [
  ["Your notes (spreadsheet)", "/export.csv?file=annotations"], ["Scores per Propaganda round (spreadsheet)", "/export.csv?file=metrics"],
  ["Every action (spreadsheet)", "/export.csv?file=actions"], ["Full report for the developer (text)", "/export.md"], ["All game data for the developer (JSON)", "/export"],
] as const;

const deleteLabels = { log: "Delete game log", save: "Delete saved game" } as const;

interface DeleteTarget {
  readonly session: SessionRow;
  readonly kind: keyof typeof deleteLabels;
}

interface Props {
  readonly api: Api;
  readonly sessions: readonly SessionRow[];
  readonly packages: readonly PackageSummary[];
  readonly onOpen: (id: string) => void;
  readonly onDeleted: (id: string) => void;
}

export function SavedGames({ api, sessions, packages, onOpen, onDeleted }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const [target, setTarget] = useState<DeleteTarget | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const selected = sessions.find((row) => row.session_id === selectedId) ?? sessions[0];

  useEffect(() => {
    if (target !== null) dialog.current?.showModal();
  }, [target]);

  function ask(session: SessionRow, kind: DeleteTarget["kind"]): void {
    setNotice("");
    setError(null);
    setTarget({ session, kind });
  }

  async function remove(): Promise<void> {
    if (target === null || active.current) return;
    active.current = true;
    setBusy(true);
    setError(null);
    const { session, kind } = target;
    try {
      if (kind === "log") {
        const { removed } = await api.clearGameLog(session.session_id);
        setNotice(removed > 0 ? `Game log deleted for ${session.name}.` : `No log entries to delete for ${session.name}.`);
      } else {
        const { deleted } = await api.deleteGame(session.session_id);
        onDeleted(session.session_id);
        setNotice(deleted ? `Saved game deleted: ${session.name}.` : `Saved game already removed: ${session.name}.`);
      }
      dialog.current?.close();
      if (kind === "save") listHeading.current?.focus();
    } catch (e) {
      setError(errorText(e));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  function scenarioTitle(row: SessionRow): string {
    return packages.find((pkg) => pkg.hash === row.package_hash)?.scenarios.find((scenario) => scenario.id === row.scenario_id)?.title
      ?? row.scenario_id.replaceAll("-", " ");
  }

  return <>
    <h2 className="campaign-list-title" ref={listHeading} tabIndex={-1}>Game records</h2>
    {selected === undefined ? <p>No saved games yet. Start a new game to add one.</p> : <div className="campaign-grid">
      <ul className="campaign-records" aria-label="Saved game records">
        {sessions.map((session) => <li key={session.session_id}>
          <button type="button" aria-pressed={session.session_id === selected.session_id} onClick={() => { setSelectedId(session.session_id); }}>
            <strong>{session.name}</strong><span>{statusNames[session.status]}</span>
          </button>
        </li>)}
      </ul>
      <section className="campaign-record campaign-fields" aria-label="Selected saved game" key={selected.session_id}>
        <h2>{selected.name}</h2>
        <p>{scenarioTitle(selected)}</p>
        <p>{statusNames[selected.status]} · Seed {selected.seed}</p>
        <div className="campaign-actions">
          <button type="button" className="campaign-primary" onClick={() => { onOpen(selected.session_id); }}>
            {selected.status === "ended" || selected.status === "readOnly" ? "View game" : "Resume"}
          </button>
          <details className="campaign-exports"><summary>Export</summary>
            <ul>{formats.map(([label, path]) => <li key={path}>
              <Download href={`/api/sessions/${encodeURIComponent(selected.session_id)}${path}`}>{label}</Download>
            </li>)}</ul>
          </details>
        </div>
        <div className="campaign-actions">
          <button type="button" className="campaign-danger-link" onClick={() => { ask(selected, "log"); }}>{deleteLabels.log}</button>
          <button type="button" className="campaign-danger-link" onClick={() => { ask(selected, "save"); }}>{deleteLabels.save}</button>
        </div>
      </section>
    </div>}
    <p role="status" className="campaign-notice">{notice}</p>
    <dialog
      className="campaign-delete"
      ref={dialog}
      aria-labelledby="campaign-delete-title"
      aria-describedby="campaign-delete-description"
      onClose={() => { setTarget(null); }}
      onCancel={(event) => { if (active.current) event.preventDefault(); }}
    >
      {target !== null && <>
        <h2 id="campaign-delete-title">{deleteLabels[target.kind]} for {target.session.name}?</h2>
        <p id="campaign-delete-description">{target.kind === "log"
          ? "This deletes the detailed History lines of every version of this game. You can still resume it. The list of actions, your notes and the scores per round stay. New moves add new lines."
          : "This removes the save, game history, notes and metrics. You cannot resume this game after deletion."}</p>
        <p className="muted">Existing exports and database backups still contain their original data.</p>
        {error !== null && <p className="bad" role="alert">{error}</p>}
        <div className="campaign-actions">
          <button type="button" autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="campaign-danger" disabled={busy} onClick={() => void remove()}>
            {busy ? "Deleting…" : deleteLabels[target.kind]}
          </button>
        </div>
      </>}
    </dialog>
  </>;
}
