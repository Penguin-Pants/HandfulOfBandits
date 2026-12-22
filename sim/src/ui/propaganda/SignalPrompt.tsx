// Propaganda prompt (07 s4.4, 11 P4-14): one y/n question per Propaganda round, off by default.
// The answer is a note with category `legal-politics-signal` anchored to the head action, so the
// metrics review (item 13) finds it in the round. A browser setting turns the prompt on.
import { useEffect, useState } from "react";
import { errorText, type Api, type BoardView, type UiFocus } from "../api.ts";

export const SIGNAL_CATEGORY = "legal-politics-signal";
export const SIGNAL_SETTING = "hob.prompt.legalPoliticsSignal";
export const SIGNAL_QUESTION = "Did Legal Space or Offices change a decision this round?";

export const signalEnabled = (): boolean => {
  try {
    return localStorage.getItem(SIGNAL_SETTING) === "on";
  } catch {
    return false;
  }
};

export interface SignalPromptProps {
  readonly api: Api;
  readonly sessionId: string;
  readonly view: BoardView;
  readonly headActionId: string;
  /** Actions on the current branch path, fork parent included: an answer on another branch does not count. */
  readonly pathIds: readonly string[];
  readonly focus: UiFocus;
}

export function SignalPrompt({ api, sessionId, view, headActionId, pathIds, focus }: SignalPromptProps) {
  const [answered, setAnswered] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { campaign, propagandaRound } = view.status;
  useEffect(() => {
    void api.annotations(sessionId).then((notes) => {
      setAnswered(notes.some((n) => {
        const context = JSON.parse(n.context) as Record<string, unknown>;
        return n.action_id !== null && pathIds.includes(n.action_id) && (JSON.parse(n.category_ids) as string[]).includes(SIGNAL_CATEGORY) && context["campaign"] === campaign && context["propaganda_round"] === propagandaRound;
      }));
    }, (e: unknown) => { setError(`Your earlier answer did not load. ${errorText(e)}`); });
  }, [api, sessionId, campaign, propagandaRound, headActionId, pathIds]);
  if (answered !== false) return answered === null && error !== null ? <p className="bad" role="alert">{error}</p> : null;
  const answer = (yes: boolean): void => {
    void api.annotate(sessionId, { anchor: "executed", actionId: headActionId, text: yes ? "y" : "n", categoryIds: [SIGNAL_CATEGORY], focus }).then(() => { setAnswered(true); }, (e: unknown) => { setError(`Your answer was not saved. ${errorText(e)} Select Yes or No again.`); });
  };
  return (
    <div className="row" aria-label="Legal Politics signal">
      <span>{SIGNAL_QUESTION}</span>
      <button type="button" onClick={() => { answer(true); }}>Yes</button>
      <button type="button" onClick={() => { answer(false); }}>No</button>
      {error !== null && <p className="bad" role="alert">{error}</p>}
    </div>
  );
}
