// Propaganda flow (08 s3.4): phase list with the open phase highlighted; Advance runs a phase with
// no choice; choice phases take a small form (Emergency step, Civic Action and Agitation spends,
// Upkeep Guard removals) for the selected spaces, set with - and + buttons (UC-5).
import { useState } from "react";
import type { AnyCommand, BoardView, LegalChoices } from "../api.ts";
import { words } from "../common/names.ts";
import { RuleLinks } from "../common/RuleLinks.tsx";
import { Stepper } from "../common/Stepper.tsx";
import { AgitationSpend } from "./AgitationSpend.tsx";
import { LegalPoliticsForm } from "./LegalPoliticsForm.tsx";
import { RedeployForm } from "./RedeployForm.tsx";
import { pkkOptionText, statePartText } from "./bot-part.ts";
import { guideOf, skipQuestion, stepName } from "./phases.ts";

export interface PropagandaPanelProps {
  readonly view: BoardView;
  readonly legal: LegalChoices;
  readonly selected: readonly string[];
  readonly onCommit: (command: AnyCommand) => void;
  /** With a bot seat: the human's faction (null in hotseat play) and the bot State part to extend. */
  readonly human?: string | null;
  readonly statePart?: Readonly<Record<string, unknown>> | null;
  /** Legal Politics with a bot State part: every choice the human PKK may submit (from the server). */
  readonly pkkOptions?: readonly Readonly<Record<string, unknown>>[] | null;
}

const SPEND_KEYS: Readonly<Record<string, readonly string[]>> = {
  civicAction: ["shifts", "coercion", "reception", "stateHarm", "displacement"],
};

export function PropagandaPanel({ view, legal, selected, onCommit, human = null, statePart = null, pkkOptions = null }: PropagandaPanelProps) {
  const { propagandaPhases, propagandaStep } = view.status;
  const phase = propagandaPhases[propagandaStep] ?? "";
  const [spend, setSpend] = useState<Record<string, Record<string, string>>>({});
  const keys = SPEND_KEYS[phase];
  const skip = skipQuestion(phase, view.status.emergencyMoves);
  const name = (id: string): string => view.spaces.find((x) => x.id === id)?.name ?? words(id);
  const set = (s: string, k: string, v: string): void => { setSpend({ ...spend, [s]: { ...spend[s], [k]: v } }); };
  // With a bot State part, the server keeps that part and takes only the PKK answers from the choice.
  const choose = (choice: unknown): void => { onCommit({ type: "PropagandaChoice", phase, choice }); };
  const spends = (): Record<string, Record<string, number>> =>
    Object.fromEntries(selected.map((s) => [s, Object.fromEntries(Object.entries(spend[s] ?? {}).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]))]));
  return (
    <section className="panel" aria-label="Propaganda">
      <details className="supporting-details" aria-label="Propaganda sequence">
        <summary>Propaganda sequence: {guideOf(phase).title} ({propagandaStep + 1} of {propagandaPhases.length})</summary>
        <ol>
          {propagandaPhases.map((p, i) => (
            <li key={p} style={{ fontWeight: i === propagandaStep ? 700 : 400 }} aria-current={i === propagandaStep ? "step" : undefined}>
              {guideOf(p).title}
            </li>
          ))}
        </ol>
      </details>
      <div className="phase-guide" aria-label="Phase guide">
        <h3>{guideOf(phase).title}</h3>
        <p>{guideOf(phase).what}</p>
        <p>
          <strong>You:</strong> {guideOf(phase).you}
        </p>
      </div>
      {legal.violations?.map((v, i) => (
        <p key={i} className="bad">
          <RuleLinks text={v.message} />
        </p>
      ))}
      {statePart !== null && <p aria-label="State bot part">{statePartText(phase, statePart, name)} Add your PKK part, or Advance for none.</p>}
      <div className="row">
        <button type="button" disabled={legal.advance !== true && statePart === null} onClick={() => { if (skip === null || window.confirm(skip)) onCommit({ type: "Advance" }); }}>
          {skip === null ? "Advance (Space)" : `Skip ${stepName(phase)} (Space)`}
        </button>
      </div>
      {phase === "redeploy" && <RedeployForm view={view} selected={selected} onChoose={choose} pieces={human === "pkk" ? ["guerrilla"] : human === "state" ? ["troops", "police"] : undefined} />}
      {phase === "legitimacy" && view.status.emergencyMoves.length > 0 && (
        <div className="row" aria-label="Emergency Rule step">
          <span>Move Emergency Rule to:</span>
          {view.status.emergencyMoves.map((m) => (
            <button key={m} type="button" onClick={() => { choose({ emergencyStep: m }); }}>
              {words(m)}
            </button>
          ))}
        </div>
      )}
      {phase === "legalPolitics" && (statePart !== null && pkkOptions !== null ? (
        <div className="row" aria-label="PKK Legal Politics choices">
          {pkkOptions.map((o) => <button key={JSON.stringify(o)} type="button" onClick={() => { choose(o); }}>{pkkOptionText(o)}</button>)}
        </div>
      ) : <LegalPoliticsForm view={view} onChoose={choose} only={human} />)}
      {phase === "upkeep" && (
        <div aria-label="Upkeep">
          {selected.map((s) => (
            <div key={s} className="row">
              <strong>{name(s)}</strong>
              <Stepper label="Guards to remove" name={`${name(s)} Guards to remove`} value={spend[s]?.["guards"] ?? "1"} onChange={(v) => { set(s, "guards", v); }} />
            </div>
          ))}
          <button type="button" disabled={selected.length === 0} onClick={() => { choose({ removeGuards: Object.fromEntries(selected.map((s) => [s, Number(spend[s]?.["guards"] ?? "1")])) }); }}>
            Remove Guards in selected spaces
          </button>
        </div>
      )}
      {phase === "agitation" && <AgitationSpend view={view} selected={selected} onSpend={spaces => { choose({ spaces }); }} />}
      {keys !== undefined && (
        <div aria-label="Spend">
          {selected.map((s) => (
            <div key={s} className="row">
              <strong>{name(s)}</strong>
              {keys.map((k) => (
                <Stepper key={k} label={words(k)} name={`${name(s)} ${words(k)}`} value={spend[s]?.[k] ?? ""} onChange={(v) => { set(s, k, v); }} />
              ))}
            </div>
          ))}
          <button type="button" disabled={selected.length === 0} onClick={() => { choose({ spaces: spends() }); }}>
            Spend in selected spaces
          </button>
        </div>
      )}
    </section>
  );
}
