// A refusal with its rule number as a link: "Rule 3.3.1 (Rally)" opens that section of the rules in a
// new tab, so the player can compare the message with the rule and the open plan stays.
import { Fragment } from "react";
import { ruleId } from "../rules/markdown.ts";

const CITATION = /(Rule \d+(?:\.\d+)+)/;

export function RuleLinks({ text }: { readonly text: string }) {
  return (
    <>
      {text.split(CITATION).map((part, i) => i % 2 === 1
        ? <a key={i} href={`/#${ruleId(part.slice("Rule ".length))}`} target="_blank" rel="noopener">{part}</a>
        : <Fragment key={i}>{part}</Fragment>)}
    </>
  );
}
