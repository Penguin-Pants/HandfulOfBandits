// Research text behind a log rule ref (11 P4-08): the section each cite names, with the cites that
// have no text listed below it.
import { useEffect, useState } from "react";
import { errorText, type RuleLookup } from "../api.ts";

export function RuleText({ rule, lookup }: { readonly rule: string; readonly lookup: (ref: string) => Promise<RuleLookup> }) {
  const [found, setFound] = useState<RuleLookup | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    lookup(rule).then(
      (r) => { if (live) setFound(r); },
      (e: unknown) => { if (live) setError(errorText(e)); },
    );
    return () => { live = false; };
  }, [rule, lookup]);
  if (error !== null) return <p className="warn" role="alert">The rule text did not load. {error}</p>;
  if (found === null) return <p className="muted">Loading rule text.</p>;
  return (
    <div className="rule-text">
      {found.sections.map((s) => (
        <div key={s.cite}>
          <strong>{`${s.cite} ${s.heading} (${s.file})`}</strong>
          {s.text !== "" && <p style={{ whiteSpace: "pre-wrap" }}>{s.text}</p>}
          {s.subsections.length > 0 && <p className="muted">{`Subsections: ${s.subsections.join("; ")}`}</p>}
        </div>
      ))}
      {found.missing.length > 0 && <p className="muted">{`The research files have no text for: ${found.missing.join(", ")}.`}</p>}
      {found.other.length > 0 && <p className="muted">{`These references are not research sections, so they have no text here: ${found.other.join("; ")}.`}</p>}
    </div>
  );
}
