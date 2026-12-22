// Rally plan header (plan 48 Phase 3 step 5, mockup v4): the action sequence, the Resource strip
// and plan-wide errors, above the space rows. The numbers come from the server (R21 c to f).
import type { ReactNode } from "react";
import type { RallyOptionsResult, RallyStrip } from "../api.ts";
import { RuleLinks } from "../common/RuleLinks.tsx";

export interface RallyHeaderProps {
  readonly options: RallyOptionsResult;
  readonly op: string;
  /** The SA label and the timing it uses; null for a Rally with no SA. */
  readonly sa: { readonly label: string; readonly timing: "before" | "after" } | null;
}

/** Strip text and status for mockup v4 cases D, E and G (R21 c to e). */
function stripText(strip: RallyStrip, op: string, saLabel: string): { readonly ok: boolean; readonly text: ReactNode } {
  const { now, sa, afterSa, rallyCost, left } = strip;
  if (sa === null) return { ok: left >= 0, text: <><b>Resources:</b> {String(now)}. {op} costs {String(rallyCost)}.</> };
  if (!sa.counted) return { ok: false, text: <><b>Resources:</b> the Special Activity plan is not complete, so its income is not counted yet. The options below fit the board as it is now.</> };
  if (sa.timing === "before" && sa.rolls) return { ok: false, text: <><b>Depends on the die roll.</b> The host posture after the roll is unknown, so legal flags are not shown as exact.</> };
  if (sa.timing === "before") {
    return { ok: left >= 0, text: <><b>Resources:</b> {String(now)} now → <b>{String(afterSa)}</b> after {saLabel} → {op} costs {String(rallyCost)} → <b>{String(left)}</b> left. Legal options use the board after {saLabel}.</> };
  }
  // R21 e: an "after" SA never funds the Rally.
  const saCost = sa.cost > 0 ? ` ${saLabel} costs ${String(sa.cost)}.` : "";
  const tail = now < rallyCost ? ` ${saLabel} income arrives after ${op}, so it cannot pay for it.` : ` ${String(left)} left.`;
  return { ok: left >= 0, text: <><b>Resources:</b> {String(now)} now. {op} costs {String(rallyCost)}.{saCost}{tail}</> };
}

export function RallyHeader({ options, op, sa }: RallyHeaderProps) {
  const { ok, text } = stripText(options.strip, op, sa?.label ?? "");
  const steps = sa === null ? [] : sa.timing === "before" ? [`${sa.label} (before)`, op] : [op, `${sa.label} (after)`];
  return (
    <>
      {steps.length > 0 && (
        <div className="seq" role="group" aria-label="Sequence">
          {steps.map((step, i) => (
            <span key={step}>
              {i > 0 && "→"}
              <span className={step === op ? "step cur" : "step"}>{`${String(i + 1)} ${step}`}</span>
            </span>
          ))}
        </div>
      )}
      <p className={ok ? "strip ok" : "strip no"} role="status" aria-label="Resource strip">
        {text}
      </p>
      {options.planWide.map((v, i) => (
        <p key={i} className="bad">
          <RuleLinks text={v.message} />
        </p>
      ))}
    </>
  );
}
