// Event panel (08 s3; 05 s5): the current card face up, both sides with owner and text. Execute
// validates, then asks each open question inline (Decisions, 08 s3.3, `decision.tsx`) until the
// command is legal. The Event box of the eligibility track focuses this panel.
import type { ActionForm, Api, AnyCommand, BoardView } from "../api.ts";
import { words } from "../common/names.ts";
import { RuleLinks } from "../common/RuleLinks.tsx";

type Card = NonNullable<BoardView["status"]["card"]>;

/** The face-up card's type and title. */
function CardHeader({ card }: { readonly card: Card }) {
  return (
    <header aria-label={`Current card ${card.title}`}>
      <span className="muted">{words(card.type)} card</span>
      <h3>{card.title}</h3>
      {card.flavor === null ? null : <p className="card-flavor"><em>{card.flavor}</em></p>}
    </header>
  );
}

/** One side's owner and text. */
const sideText = (side: "unshaded" | "shaded", s: NonNullable<Card["unshaded"]>) => <p><em>{side}</em> ({s.owner === null ? "either faction" : words(s.owner)}{s.blockOnly ? ", only to block the other side" : ""}): {s.text}</p>;

/** The current card face up and read only: shown while a bot chooses and outside card play. */
export function CardFace({ view }: { readonly view: BoardView }) {
  const card = view.status.card;
  if (card === null) return null;
  return (
    <section className="panel card-face" aria-label="Card">
      <CardHeader card={card} />
      {(["unshaded", "shaded"] as const).map((side) => {
        const s = card[side];
        return s === null ? null : <div key={side} className={`event-side ${side}`} data-owner={s.owner ?? "either"}>{sideText(side, s)}</div>;
      })}
    </section>
  );
}
import type { PlanEvent, PlanState } from "../faction/plan.ts";
import { DecisionView, useDecisionFlow } from "./decision.tsx";

export interface EventPanelProps {
  readonly onTargets?: (ids: readonly string[] | null) => void;
  readonly api: Api;
  readonly sessionId: string;
  readonly view: BoardView;
  readonly faction: string | null;
  readonly eventOpen: boolean;
  /** Why the Event box is closed, from the server. */
  readonly closedReason?: string | null;
  readonly onCommit: (command: AnyCommand) => void;
  /** Plan forms for a free action's plan. */
  readonly forms: readonly ActionForm[];
  readonly plan: PlanState;
  readonly dispatch: (event: PlanEvent) => void;
  /** A spaces or free-action plan question opened (true) or closed (false): the map builds the
   * Event's plan, whose spaces are the picks of a spaces question. */
  readonly onFreeAction?: (open: boolean) => void;
}

export function EventPanel({ onTargets, api, sessionId, view, faction, eventOpen, closedReason = null, onCommit, forms, plan, dispatch, onFreeAction }: EventPanelProps) {
  const card = view.status.card;
  const { pending, run, answer } = useDecisionFlow({ api, sessionId, onCommit, onTargets, onFreeAction, forms, dispatch, build: (side, answers) => (faction === null ? null : { type: "ChooseEvent", faction, side, answers, chooseMoveFaces: true }) });
  if (card === null) return null;
  const blocked = !card.encoded ? "The app cannot run this card yet. This is a limit of the app, not a rule. Choose another box."
    : eventOpen ? null : closedReason ?? "The game waits for another choice, so the Event box is not open now.";

  return (
    <section id="event-panel" className="panel card-face" aria-label="Event panel" tabIndex={-1}>
      <CardHeader card={card} />
      {(["unshaded", "shaded"] as const).map((side) => {
        const s = card[side];
        if (s === null) return null;
        return (
          <div key={side} className={`event-side ${side}`} data-owner={s.owner ?? "either"}>
            {sideText(side, s)}
            <button type="button" disabled={blocked !== null} title={blocked ?? ""} onClick={() => void run(side, [])}>
              Execute {side}
            </button>
          </div>
        );
      })}
      {blocked !== null && <p className="hint"><RuleLinks text={blocked} /></p>}
      <DecisionView pending={pending} view={view} faction={faction} forms={forms} plan={plan} dispatch={dispatch} answer={answer} />
    </section>
  );
}
