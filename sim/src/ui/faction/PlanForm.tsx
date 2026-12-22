// Plan form (UC-5): the spaces, moves and choices of one action and its SA, all by mouse. Map
// clicks pick spaces, a drag on the map adds a move, steppers set counts, buttons set choices.
import type { ReactNode } from "react";
import type { BoardView, FormField, RallyOptionFlag, RallyOptionsResult, RallySpaceOptions } from "../api.ts";
import { words } from "../common/names.ts";
import { Stepper } from "../common/Stepper.tsx";
import { Tip } from "../common/Tip.tsx";
import { dragMode, readTakeValue, shown, takeValue, type PlanEvent, type PlanState, type Side, type Values } from "./plan.ts";

/**
 * Choice buttons for a fixed list of options; the pressed one is the value. A press on the pressed
 * option clears it, unless `sticky` (plan 48 Phase 3 step 3). An option in `off` carries its reason:
 * `aria-disabled`, a tooltip and no action on press (step 2, the `OpTip` pattern).
 */
export function Choice({ label, name = label, options, value, onChange, off = {}, sticky = false }: { readonly label: string; readonly name?: string; readonly options: readonly string[]; readonly value: string; readonly onChange: (v: string) => void; readonly off?: Readonly<Record<string, string>>; readonly sticky?: boolean }) {
  return (
    <span className="choice" role="group" aria-label={name}>
      <span className="stepper-label">{label}</span>
      {options.map((o) => {
        const reason = off[o];
        const button = (
          <button key={o} type="button" aria-pressed={value === o} aria-disabled={reason === undefined ? undefined : true} onClick={() => { if (reason === undefined && !(sticky && value === o)) onChange(value === o ? "" : o); }}>
            {words(o)}
          </button>
        );
        return reason === undefined ? button : <Tip key={o} heading={words(o)} text={reason}>{button}</Tip>;
      })}
    </span>
  );
}

/**
 * One location's choices: buttons for options, steppers for numbers. Moves come from the map.
 * `rally`: the server's options and place limit for this space (plan 48 R11, R21 a and b).
 */
export function Fields({ fields, values, onChange, at, loc, rally }: { readonly fields: readonly FormField[]; readonly values: Values; readonly onChange: (key: string, value: string) => void; readonly at?: string; readonly loc?: string; readonly rally?: RallySpaceOptions | undefined }) {
  const name = (label: string): string => (at === undefined ? label : `${at} ${label}`);
  const flags: Readonly<Record<string, RallyOptionFlag | undefined>> = rally?.options ?? {};
  const visible = fields.filter((f) => shown(fields, f, values, loc));
  const off = Object.fromEntries(Object.entries(flags).flatMap(([o, x]) => (x === undefined || x.legal || x.uncertain ? [] : [[o, x.reason ?? ""]])));
  const notes = [...new Set(Object.values(flags).flatMap((x) => (x?.uncertain === true && x.reason !== null ? [x.reason] : [])))];
  const select = visible.some((f) => f.kind === "select");
  const lines = [...(select ? Object.entries(off).map(([o, reason]) => `${words(o)}: ${reason}`) : []), ...(select ? notes : [])];
  return (
    <>
      {visible.map((f) =>
        f.kind === "select" ? (
          <Choice key={f.key} label={f.label} name={name(f.label)} options={f.options ?? []} value={values[f.key] ?? f.default ?? ""} onChange={(v) => { onChange(f.key, v); }} off={off} sticky={f.default !== undefined} />
        ) : f.kind === "number" ? (
          f.blankIsMax === true ? (
            <Stepper key={f.key} label={f.label} name={name(f.label)} value={values[f.key] ?? ""} onChange={(v) => { onChange(f.key, v); }} min={1} {...(rally === undefined ? {} : { max: rally.limit })} blank={rally === undefined ? (f.blank ?? "") : `${f.blank ?? "max"} (${String(rally.limit)})`} blankIsMax />
          ) : (
            <Stepper key={f.key} label={f.label} name={name(f.label)} value={values[f.key] ?? f.default ?? ""} onChange={(v) => { onChange(f.key, v); }} {...(f.blank === undefined ? {} : { blank: f.blank })} />
          )
        ) : f.kind === "take" ? (
          <TakeField key={f.key} field={f} value={values[f.key] ?? ""} open={values[`${f.key}:open`] === "1"} loc={loc} name={name} onChange={onChange} />
        ) : null,
      )}
      {lines.length > 0 && (
        <span className="option-notes">
          {lines.map((line) => <span key={line} className="option-note">{line}</span>)}
        </span>
      )}
    </>
  );
}

/**
 * DEC-107 source picker: map spaces to take pieces of one type from, each with a count, never this space.
 * Open at once when none is Available; otherwise behind a "Take from map" button, for a draft that needs more.
 */
function TakeField({ field, value, open, loc, name, onChange }: { readonly field: FormField; readonly value: string; readonly open: boolean; readonly loc?: string | undefined; readonly name: (label: string) => string; readonly onChange: (key: string, value: string) => void }) {
  const what = words(field.piece ?? "");
  if (!open && (field.available ?? 0) > 0 && readTakeValue(value).length === 0) {
    return <button type="button" onClick={() => { onChange(`${field.key}:open`, "1"); }}>Take {what} from map</button>;
  }
  return <TakeSources label={`${field.label}: ${what}`} name={name(`Take ${what} from`)} options={(field.options ?? []).filter((o) => o !== loc)} value={value} onChange={(v) => { onChange(field.key, v); }} />;
}

/**
 * Source spaces to take pieces from, each a toggle with its own count (DEC-107). `value` is the
 * `space=count` list of `readTakeValue`. The Operation form and the ARGK Formed panel share it.
 */
export function TakeSources({ label, name, options, value, onChange }: { readonly label: string; readonly name: string; readonly options: readonly string[]; readonly value: string; readonly onChange: (value: string) => void }) {
  const picked = readTakeValue(value);
  const count = (space: string): number => picked.find(([s]) => s === space)?.[1] ?? 0;
  const set = (space: string, n: number): void => {
    const rest = picked.filter(([s]) => s !== space);
    onChange(takeValue(n > 0 ? [...rest, [space, n]] : rest));
  };
  return (
    <span className="take-field choice" role="group" aria-label={name}>
      <span className="stepper-label">{label}</span>
      {options.map((o) => (
        <span key={o}>
          <button type="button" aria-pressed={count(o) > 0} onClick={() => { set(o, count(o) > 0 ? 0 : 1); }}>{words(o)}</button>
          {count(o) > 0 && <Stepper label="Pieces" name={`${name} ${words(o)} count`} value={String(count(o))} min={1} onChange={(v) => { set(o, Number(v)); }} />}
        </span>
      ))}
    </span>
  );
}

export interface PlanFormProps {
  readonly view: BoardView;
  readonly faction: string;
  readonly op: { readonly id: string; readonly label: string; readonly fields: readonly FormField[]; readonly summary?: string };
  readonly sa?: { readonly id: string; readonly label: string; readonly fields: readonly FormField[]; readonly summary?: string } | undefined;
  readonly plan: PlanState;
  readonly dispatch: (event: PlanEvent) => void;
  /** Rally legal options per Op space (plan 48 Phase 3). */
  readonly rally?: RallyOptionsResult | undefined;
  /** Shown above the Op space rows: the sequence, the Resource strip and plan-wide errors (step 5). */
  readonly header?: ReactNode;
}

export function PlanForm({ view, faction, op, sa, plan, dispatch, rally, header }: PlanFormProps) {
  const name = (id: string): string => view.spaces.find((s) => s.id === id)?.name ?? words(id);
  /** Faces this faction's mobile pieces can show, from the piece data: a preceding SA can flip
   * pieces, so the faces at the origin now are not the limit. */
  const faces = [...new Set(view.forces.filter((p) => p.faction === faction && !p.isBase).flatMap((p) => p.states))];
  const part = (side: Side, form: NonNullable<PlanFormProps["sa"]>) => {
    const p = plan[side];
    const mode = dragMode(form.fields, form.id);
    const target = plan.target === side;
    return (
      <div aria-label={side === "op" ? "Plan" : "Special Activity plan"} className="plan-part">
        <p className="hint">
          <strong>{form.label}:</strong>{" "}
          {target
            ? mode === null
              ? "click spaces on the map (Shift-click adds more)."
              : "drag on the map from a space to the destination of the pieces. Each drag adds 1 piece."
            : "click the button above to build this part on the map."}
        </p>
        {form.summary !== undefined && form.summary !== "" && <p className="action-summary">{form.summary}</p>}
        {side === "op" && header}
        {p.locations.length === 0 && <p className="muted">No spaces yet.</p>}
        {p.locations.map((loc) => (
          <div key={loc} className="plan-loc">
            <div className="row">
              <strong>{name(loc)}</strong>
              <Fields fields={form.fields} at={name(loc)} loc={loc} rally={side === "op" ? rally?.spaces[loc] : undefined} values={p.values[loc] ?? {}} onChange={(key, value) => { dispatch({ type: "value", side, loc, key, value }); }} />
            </div>
            {(p.moves[loc] ?? []).map((m, index) => {
              const label = `${name(m.from)} to ${name(m.to ?? loc)}`;
              const options = faces.length > 1 ? faces : [];
              return (
                <div key={`${m.from}-${m.to ?? ""}-${String(index)}`} className="row plan-move" aria-label={`Move ${label}`}>
                  <span>
                    {name(m.from)} → {name(m.to ?? loc)}
                  </span>
                  <Stepper label="Pieces" name={`Pieces ${label}`} value={String(m.count)} onChange={(v) => { dispatch({ type: "move", side, loc, index, count: Number(v) }); }} />
                  {options.length > 0 && <Choice label="Face" name={`Face ${label}`} options={options} value={m.face ?? ""} onChange={(v) => { dispatch({ type: "move", side, loc, index, count: m.count, face: v === "" ? null : v }); }} />}
                  <button type="button" aria-label={`Remove move ${label}`} onClick={() => { dispatch({ type: "move", side, loc, index, count: 0 }); }}>
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  };
  return (
    <div className="plan-form">
      {sa !== undefined && (
        <div className="row" role="group" aria-label="Map builds">
          <span>Map builds:</span>
          <button type="button" aria-pressed={plan.target === "op"} onClick={() => { dispatch({ type: "target", target: "op" }); }}>
            {op.label} spaces
          </button>
          <button type="button" aria-pressed={plan.target === "sa"} onClick={() => { dispatch({ type: "target", target: "sa" }); }}>
            {sa.label} spaces
          </button>
        </div>
      )}
      {part("op", op)}
      {sa !== undefined && part("sa", sa)}
    </div>
  );
}
