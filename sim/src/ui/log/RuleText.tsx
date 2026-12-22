// The printed rule or card text behind a log line, so the player can compare the result with the rule.
import { useEffect, useState } from "react";
import { errorText, type PrintedRule } from "../api.ts";
import { RuleLinks } from "../common/RuleLinks.tsx";
import { Body } from "../rules/Body.tsx";
import { parseRules } from "../rules/markdown.ts";

/** Section numbers stay plain here: a link would leave the game. The heading links to the Rules screen. */
const NO_LINKS: ReadonlySet<string> = new Set();

export function RuleText({ rule, lookup }: { readonly rule: string; readonly lookup: (key: string) => Promise<PrintedRule> }) {
  const [found, setFound] = useState<PrintedRule | null>(null);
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
      <strong><RuleLinks text={found.label} /></strong>
      <Body blocks={parseRules(found.text)} known={NO_LINKS} />
    </div>
  );
}
