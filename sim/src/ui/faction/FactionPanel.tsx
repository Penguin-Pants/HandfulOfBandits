// Faction panel (08 s3.2): boxes, Op list with OK or the first violation (T-UI-03), plan building
// on the map by mouse (UC-5), live validation, preview, commit with Enter. The Pass box is the one
// Pass control.
import { Tip } from "../common/Tip.tsx";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { confirmWarnings } from "../common/confirm.ts";
import { errorText, type Api, type AnyCommand, type BoardView, type CommandValidation, type LegalChoices, type RallyOptionFlag } from "../api.ts";
import { words } from "../common/names.ts";
import { RuleLinks } from "../common/RuleLinks.tsx";
import { FactionMark } from "../common/FactionMark.tsx";
import { previewLine } from "../log/plain.ts";
import { EligibilityTrack } from "./EligibilityTrack.tsx";
import { agitationRows, AgitationColumns, type Spend } from "../propaganda/AgitationSpend.tsx";
import { Fields, PlanForm } from "./PlanForm.tsx";
import { RallyHeader } from "./RallyHeader.tsx";
import { dragMode, perLocation, toCommand, type Draft, type PlanEvent, type PlanState, type Values } from "./plan.ts";

export interface FactionPanelProps {
  readonly onTargets?: (ids: readonly string[] | null) => void;
  readonly api: Api;
  readonly sessionId: string;
  readonly view: BoardView;
  readonly legal: LegalChoices;
  /** The map-built part of the plan (spaces, values, moves), shared with the board. */
  readonly plan: PlanState;
  readonly dispatch: (event: PlanEvent) => void;
  readonly onCommit: (command: AnyCommand) => void;
  readonly onDraft: (command: AnyCommand | null) => void;
}

const OP_BOXES = ["limitedOp", "opOnly", "opSa"];

/** Approved Declare Ceasefire text (docs/prototype/30 s2.1). */
const DECLARE_TEXT = "This uses your Limited Op box, from Campaign C3 on. The ceasefire becomes Declared and Europe rises by 1. While it lasts, a PKK Attack, Ambush or Strike Collaborators breaks it (Rule 8.6).";

/**
 * Rule tooltip on an action button. The enabled button is the trigger, so it carries the
 * description for screen readers. A disabled button gets no pointer events, so it sits in a span.
 */
function OpTip({ action, disabled, text, children }: { readonly action: { readonly label: string }; readonly disabled: boolean; readonly text: string; readonly children: ReactElement }) {
  return (
    <Tip heading={action.label} text={text}>
      {disabled ? <span className="tip-target">{children}</span> : children}
    </Tip>
  );
}

export function FactionPanel({ onTargets, api, sessionId, view, legal, plan, dispatch, onCommit, onDraft }: FactionPanelProps) {
  const resume = view.status.pending?.resume;
  const faction = legal.faction ?? "";
  const actions = legal.actions ?? [];
  const [box, setBox] = useState<string | null>(resume?.box ?? null);
  const [op, setOp] = useState<string | null>(resume?.op ?? null);
  const [sa, setSa] = useState<string | null>(null);
  const [saTiming, setSaTiming] = useState<"before" | "after">("after");
  const [subSpaces, setSubSpaces] = useState<readonly string[]>([]);
  const [subValues, setSubValues] = useState<Readonly<Record<string, Values>>>({});
  const [validation, setValidation] = useState<{ key: string; rallyKey: string; op: string | null; result: CommandValidation } | null>(null);
  useEffect(() => {
    if (resume !== undefined) {setBox(resume.box); setOp(resume.op); setSa(null);}
  }, [view.status.pending?.id]);
  const form = actions.find((a) => a.id === op);
  const sub = form?.subAction ?? null;
  const saForm = actions.find((a) => a.id === sa);
  const targetIds = plan.target === "sa" ? saForm?.locations : form?.locations;
  useEffect(() => { onTargets?.(targetIds ?? null); return () => {onTargets?.(null);}; }, [targetIds, onTargets]);
  const locations = plan.op.locations;
  /** A failed check of the plan: its text, and the count that starts it again. */
  const [checkError, setCheckError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const rallyKey = JSON.stringify([box, op, plan.op, sa, saTiming, plan.sa]);
  const rallyControls = validation?.rallyKey === rallyKey ? validation.result.rallyAgitation : undefined;
  // DEC-97: Agitate is offered only in spaces the server marks eligible, so a stale pick drops out.
  const agitating = sub?.id === "agitate";
  const pickable = agitating ? locations.filter(loc => rallyControls?.[loc]?.eligible === true) : locations;
  const activeSubSpaces = subSpaces.filter(s => pickable.includes(s));
  const subActions = sub === null ? [] : activeSubSpaces.flatMap(space => {
    const params = perLocation(sub.fields, subValues[space] ?? {}) as Record<string, number>;
    return sub.id === "agitate" && !Object.values(params).some(n => n > 0) ? [] : [{ action: sub.id, space, params }];
  });
  const draft: Draft | null =
    box === null || op === null
      ? null
      : {
          box, op, plan,
          sa: sa === null ? null : { action: sa, timing: saForm?.timing ?? saTiming },
          subActions,
        };
  const command = draft === null ? null : toCommand(faction, draft, actions);
  const key = JSON.stringify(command);
  const result = validation?.key === key ? validation.result : null;
  // Plan 48 Phase 3 step 5: Rally options belong to the full command `key` (they depend on draft
  // Agitation, which `rallyKey` leaves out). The form shows the latest result for this Op until the
  // next one arrives, so the steppers stay in place; only the fresh `result` triggers R22.
  const rally = validation !== null && validation.op === op ? validation.result.rallyOptions : undefined;
  const rallyDraft = Object.fromEntries(subActions.map(({ space, params }) => [space, {
    shifts: params["shifts"] ?? 0, coercion: params["coercion"] ?? 0, pkkHarm: params["pkkHarm"] ?? 0,
  }]));
  const setRallySpend = (id: string, spend: Spend): void => {
    const values = Object.fromEntries(Object.entries(spend).filter(([, n]) => n > 0).map(([action, n]) => [action, String(n)]));
    setSubValues(previous => ({ ...previous, [id]: values }));
  };

  useEffect(() => {
    onDraft(command);
    if (command === null) {
      setValidation(null);
      return;
    }
    let live = true;
    setCheckError(null);
    api.validate(sessionId, command).then((r) => { if (live) setValidation({ key, rallyKey, op, result: r }); }, (e: unknown) => { if (live) setCheckError(errorText(e)); });
    return () => { live = false; };
    // The command is rebuilt each render; `key` is its stable identity. `attempt` checks it again.
  }, [key, attempt]);

  // R22 (plan 48 Phase 3 step 6): a fresh result that marks the chosen option illegal sets it back
  // to the field default (place). Never on an uncertain flag; never when the default is chosen, so
  // the fallback cannot loop.
  useEffect(() => {
    const spaces = result?.rallyOptions?.spaces;
    const choice = form?.fields.find((f) => f.kind === "select" && f.default !== undefined);
    const fallback = choice?.default;
    if (spaces === undefined || choice === undefined || fallback === undefined) return;
    for (const loc of plan.op.locations) {
      const chosen: string = plan.op.values[loc]?.[choice.key] ?? fallback;
      const flags: Readonly<Record<string, RallyOptionFlag | undefined>> = spaces[loc]?.options ?? {};
      const flag = flags[chosen];
      if (chosen !== fallback && flag !== undefined && !flag.legal && !flag.uncertain) dispatch({ type: "value", side: "op", loc, key: choice.key, value: fallback });
    }
  }, [result]);

  // Drags on the map add moves only for an action that moves pieces (UC-5).
  useEffect(() => {
    dispatch({ type: "modes", op: dragMode(form?.fields, op), sa: dragMode(saForm?.fields, sa) });
  }, [op, sa]);

  const clear = (): void => {
    setBox(resume?.box ?? null);
    setOp(resume?.op ?? null);
    setSa(null);
    setSaTiming("after");
    setSubSpaces([]);
    setSubValues({});
    dispatch({ type: "reset" });
  };
  // The key listener is registered once and reads the latest render through this ref, so a key
  // pressed right after a validation result arrives never sees an older plan.
  const latest = useRef({ command, result, onCommit, clear });
  latest.current = { command, result, onCommit, clear };
  // Enter commits a valid plan and Esc clears it, anywhere on the page except the note bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof Element ? e.target : null;
      if (target instanceof HTMLElement && (["INPUT","TEXTAREA","SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      const { command, result, onCommit, clear } = latest.current;
      // The browser owns Escape while fullscreen is active; keep the unfinished plan.
      if (e.key === "Escape" && document.fullscreenElement) return;
      if (e.key === "Escape") clear();
      // Enter commits only from the page itself. Buttons and map spaces keep Enter for their own action.
      if (target !== null && target !== document.body) return;
      if (e.key === "Enter" && command !== null && result?.ok === true) {
        e.preventDefault();
        if (!confirmWarnings(result.warnings)) return;
        onCommit(command);
        clear();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, []);
  const pickBox = (b: string): void => {
    if (b === "pass") onCommit({ type: "Pass", faction });
    else if (b === "event") document.getElementById("event-panel")?.focus();
    else {
      setBox(b);
      // Only the Op + SA box pays for a Special Activity: a choice left from it would block the plan unseen.
      if (b !== "opSa" && sa !== null) {
        setSa(null);
        dispatch({ type: "clear", side: "sa" });
      }
    }
  };

  const spaceName = (id: string): string => view.spaces.find((s) => s.id === id)?.name ?? words(id);
  /** "OK in A, B, C and 2 more": names, with a long list cut so the plan stays in view (UC-9). */
  const where = (ids: readonly string[]): string => {
    const names = ids.map(spaceName);
    return names.length <= 4 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${String(names.length - 3)} more`;
  };
  return (
    <section className="panel" aria-label="Faction panel">
      <h3>
        <FactionMark faction={faction} />{words(faction)} <span className="muted">{legal.first === true ? "First Eligible" : "Second Eligible"}</span>
      </h3>
      <p className="hint" aria-live="polite">
        {box === null
          ? "Step 1: pick a box. For the Event, use the card panel below."
          : op === null
            ? "Step 2: pick an Operation."
            : locations.length === 0
              ? "Step 3: build the plan on the map (see below)."
              : result?.ok === true
                ? "Step 4: check the preview, then Commit."
                : "Fix the problems shown below, or change the plan."}
      </p>
      {view.status.pending?.resume !== undefined && <p role="status">{view.status.pending.prompt}</p>}
      <EligibilityTrack legal={legal} view={view} picked={box} onPick={pickBox} />
      {box === "limitedOp" && view.status.ceasefireDeclare && (
        <div className="row" aria-label="Ceasefire">
          <button type="button" title={DECLARE_TEXT} onClick={() => { onCommit({ type: "DeclareCeasefire", faction }); clear(); }}>Declare Ceasefire</button>
          <span className="muted">{DECLARE_TEXT}</span>
        </div>
      )}
      {box !== null && OP_BOXES.includes(box) && (
        <ul className="operation-list" aria-label="Operations">
          {actions.filter((a) => a.kind === "op").map((a) => (
            <li key={a.id}>
              <OpTip action={a} disabled={!a.ok && box !== "opSa"} text={a.ok || box !== "opSa" ? a.summary : `${a.summary} No location is legal for it alone. A Special Activity before it can change that.`}>
                <button type="button" disabled={!a.ok && box !== "opSa"} aria-pressed={op === a.id} onClick={() => { setOp(a.id); }}>
                  {a.label}
                </button>
              </OpTip>{" "}
              <span className="muted">{a.cost}</span> {a.ok ? <Tip text={a.locations.map(spaceName).join(", ")}><span tabIndex={0}>OK{a.locations.length === 0 ? "" : ` in ${where(a.locations)}`}</span></Tip> : <span className="bad"><RuleLinks text={a.reason ?? ""} /></span>}
            </li>
          ))}
        </ul>
      )}
      {form !== undefined && (
        <>
          {box === "opSa" && (
            <div className="row" role="group" aria-label="Special Activity">
              <span className="stepper-label">Special Activity</span>
              {actions.filter((a) => a.kind === "sa").map((a) => (
                <Tip key={a.id} heading={a.label} text={a.summary}>
                  <button type="button" aria-pressed={sa === a.id} onClick={() => { setSa(sa === a.id ? null : a.id); dispatch({ type: "clear", side: "sa" }); }}>
                    {a.label}
                  </button>
                </Tip>
              ))}
            </div>
          )}
          {saForm !== undefined && saForm.timing === undefined && (
            <div className="row" role="group" aria-label="Special Activity timing">
              <span className="stepper-label">When</span>
              <button type="button" aria-pressed={saTiming === "before"} onClick={() => { setSaTiming("before"); }}>
                Before the Operation
              </button>
              <button type="button" aria-pressed={saTiming === "after"} onClick={() => { setSaTiming("after"); }}>
                After the Operation
              </button>
            </div>
          )}
          <PlanForm view={view} faction={faction} op={form} sa={saForm} plan={plan} dispatch={dispatch} rally={rally} header={rally === undefined ? undefined : <RallyHeader options={rally} op={form.label} sa={saForm === undefined ? null : { label: saForm.label, timing: saForm.timing ?? saTiming }} />} />
          {form.subAction !== null && locations.length > 0 && (
            <div className="row" role="group" aria-label="Sub-action">
              <span className="stepper-label">{words(form.subAction.id)} in</span>
              {agitating && rallyControls === undefined && <p className="hint">Agitation options appear after Rally placement is valid.</p>}
              {agitating && rallyControls !== undefined && pickable.length === 0 && <p className="hint"><RuleLinks text="No selected space can Agitate. Rule 3.6.2 (Agitation): Agitation needs a domestic space with a PKK Base or PKK Control. During a Rally, ERNK also permits a City with a Guerrilla. Select another space to Agitate." /></p>}
              {pickable.map((loc) => (
                <button key={loc} type="button" aria-pressed={subSpaces.includes(loc)} onClick={() => { setSubSpaces(subSpaces.includes(loc) ? subSpaces.filter(s => s !== loc) : (form.subAction?.maxSpaces ?? 1) === 1 ? [loc] : [...subSpaces, loc].slice(-(form.subAction?.maxSpaces ?? 1))); }}>
                  {view.spaces.find((s) => s.id === loc)?.name ?? words(loc)}
                </button>
              ))}
              {sub?.id !== "agitate" && activeSubSpaces.map(space => <Fields key={space} at={view.spaces.find(s => s.id === space)?.name ?? words(space)} fields={sub?.fields ?? []} values={subValues[space] ?? {}} onChange={(k, v) => { setSubValues({...subValues, [space]: {...subValues[space], [k]: v}}); }} />)}
            </div>
          )}
          {agitating && rallyControls !== undefined && activeSubSpaces.length > 0 && (
            <div className="agitation-spend">
              <AgitationColumns rally rows={agitationRows(view, activeSubSpaces, rallyDraft, rallyControls)} onChange={setRallySpend} />
            </div>
          )}
        </>
      )}
      {checkError !== null && command !== null && <div className="row"><p className="bad" role="alert">The app could not check this plan. {checkError}</p><button type="button" onClick={() => { setAttempt(attempt + 1); }}>Check again</button></div>}
      {result !== null && (
        <div aria-label="Validation">
          {/* With Rally options, plan-wide errors show once in the header (R21 f). */}
          {result.violations.filter((v) => result.rallyOptions === undefined || v.location !== null).map((v, i) => (
            <p key={i} className="bad">
              <RuleLinks text={v.message} />
            </p>
          ))}
          {result.warnings.map((w, i) => (
            <p key={`w${String(i)}`} className="warn" role="alert"><RuleLinks text={w.message} /></p>
          ))}
          {result.ok && (
            <ul aria-label="Preview">
              {result.preview.effects.map((e, i) => <li key={i}>{previewLine(e, view)}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" disabled={command === null || result?.ok !== true} onClick={() => { if (command !== null && confirmWarnings(result?.warnings ?? [])) { onCommit(command); clear(); } }}>
          Commit (Enter)
        </button>
        <button type="button" onClick={clear}>
          Clear (Esc)
        </button>
      </div>
    </section>
  );
}
