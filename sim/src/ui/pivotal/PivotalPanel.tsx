// Pivotal window (05 s4; approved text docs/prototype/31 s6.1). ARGK Formed allocates recruits with
// steppers; the other Pivotals ask their questions through the shared Decision flow.
import { useState } from "react";
import type { ActionForm, Api, AnyCommand, BoardView } from "../api.ts";
import { Stepper } from "../common/Stepper.tsx";
import { DecisionView, useDecisionFlow } from "../event/decision.tsx";
import { TakeSources } from "../faction/PlanForm.tsx";
import { readTakeValue } from "../faction/plan.ts";
import type { PlanEvent, PlanState } from "../faction/plan.ts";

const ARGK = "DK-015";
const CARDS: Readonly<Record<string, { readonly title: string; readonly guide: string }>> = {
  [ARGK]: { title: "ARGK Formed", guide: "Guerrillas at Bases flip Underground. PKK gains Resources." },
  "DK-054": { title: "Serhildan", guide: "Shift up to 3 spaces with PKK pieces and no Office one level toward Opposition. Europe +1." },
  "DK-076": { title: "Area Domination", guide: "Free Sweep in up to 3 Mountain spaces, Village Clearance may follow in one of them at normal cost, then free Assault in those spaces." },
  "DK-098": { title: "Coercive Diplomacy on Syria", guide: "Syria to Hostile. Guerrillas there Activate and the Leadership goes Abroad." },
};

export interface PivotalPanelProps {
  readonly view: BoardView;
  readonly onCommit: (command: AnyCommand) => void;
  readonly api: Api;
  readonly sessionId: string;
  readonly forms: readonly ActionForm[];
  readonly plan: PlanState;
  readonly dispatch: (event: PlanEvent) => void;
  readonly onTargets?: (ids: readonly string[] | null) => void;
  readonly onFreeAction?: (open: boolean) => void;
}

export function PivotalPanel({ view, onCommit, api, sessionId, forms, plan, dispatch, onTargets, onFreeAction }: PivotalPanelProps) {
  const [placements, setPlacements] = useState<Readonly<Record<string, number>>>({});
  // DEC-107: when the recruits exceed the Available Guerrillas, each Base space may name map sources,
  // each with a count (`space=count` list, as in the Operation form).
  const [sources, setSources] = useState<Readonly<Record<string, string>>>({});
  const pending = view.status.pending ?? null;
  const flow = useDecisionFlow({ api, sessionId, onCommit, onTargets, onFreeAction, forms, dispatch, build: (card, answers) => (pending === null ? null : { type: "PlayPivotal", faction: pending.faction, card, answers, chooseMoveFaces: true }) });
  if (pending === null || view.status.phase !== "pivotal") return null;
  const offers = pending.answers.flatMap((a) => (typeof a === "object" && a !== null && !Array.isArray(a) && "card" in a && typeof a.card === "string" ? [{ card: a.card, maxPlace: "maxPlace" in a && typeof a.maxPlace === "number" ? a.maxPlace : 0 }] : []));
  const total = Object.values(placements).reduce((a, n) => a + n, 0);
  // A shortfall, not only an empty pool, opens the sources (Codex review on #218).
  const short = total > (view.forces.find(f => f.piece === "guerrilla")?.available ?? 0);
  const holders = view.spaces.filter(s => s.pieces.some(p => p.piece === "guerrilla" && p.count > 0));
  const takes = (): Record<string, {piece: string; space: string; count: number}[]> => Object.fromEntries(Object.entries(sources).flatMap(([id, value]) => {
    const list = readTakeValue(value).filter(([space]) => space !== id).map(([space, count]) => ({piece: "guerrilla", space, count}));
    return list.length === 0 || (placements[id] ?? 0) === 0 ? [] : [[id, list]];
  }));
  return <section className="panel card-face" aria-label="Pivotal window">
    <p className="card-prompt">{pending.prompt}</p>
    {offers.map(({ card, maxPlace }) => {
      const info = CARDS[card] ?? { title: card, guide: "" };
      return <div key={card} className="pivotal-offer" aria-label={`Pivotal card ${card}`} role="group">
        <header><span className="card-id">{card}</span> <span className="muted">pivotal</span>
          <h3>{info.title}</h3>
          {view.status.pivotalFlavor?.[card] === undefined ? null : <p className="card-flavor"><em>{view.status.pivotalFlavor[card]}</em></p>}
        </header>
        {card === ARGK ? <>
          <p>Place up to {maxPlace} Guerrillas at PKK Bases. {info.guide}</p>
          {view.spaces.filter(s => s.pieces.some(p => p.piece === "pkkBase" && p.count > 0)).map(s => <div key={s.id}><Stepper label={s.name} value={String(placements[s.id] ?? 0)} max={maxPlace - total + (placements[s.id] ?? 0)} onChange={value => {setPlacements({...placements, [s.id]: Number(value)});}} />
            {short && (placements[s.id] ?? 0) > 0 && <TakeSources label="Take from map" name={`Take Guerrillas for ${s.name} from`} options={holders.filter(h => h.id !== s.id).map(h => h.id)} value={sources[s.id] ?? ""} onChange={v => {setSources({...sources, [s.id]: v});}} />}
          </div>)}
          <button type="button" onClick={() => {onCommit({type: "PlayPivotal", faction: pending.faction, card, placements, ...(short && Object.keys(takes()).length > 0 ? {take: takes()} : {})});}}>Play {info.title}</button>
        </> : <>
          <p>{info.guide}</p>
          <button type="button" onClick={() => void flow.run(card, [])}>Play {info.title}</button>
        </>}
      </div>;
    })}
    <DecisionView pending={flow.pending} view={view} faction={pending.faction} forms={forms} plan={plan} dispatch={dispatch} answer={flow.answer} />
    <div className="row"><button type="button" onClick={() => {onCommit({type: "ResolveDecision", decisionId: pending.id, answer: "decline"});}}>Decline for this card</button></div>
  </section>;
}
