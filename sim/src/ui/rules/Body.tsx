// Rules text as elements: the Rules screen and the Rule button of a History line show the same text.
import { Fragment } from "react";
import { inline, ruleId, type Block } from "./markdown.ts";

/** Inline text with bold, italic and links for each section reference that exists. */
export function Text({ text, known }: { readonly text: string; readonly known: ReadonlySet<string> }) {
  return (
    <>
      {inline(text).map((p, n) => {
        if (p.t === "b") return <strong key={n}>{p.text}</strong>;
        if (p.t === "i") return <em key={n}>{p.text}</em>;
        if (p.t === "ref") return known.has(p.num) ? <Fragment key={n}>(<a href={`#${ruleId(p.num)}`}>{p.num}</a>)</Fragment> : <Fragment key={n}>({p.num})</Fragment>;
        return <Fragment key={n}>{p.text}</Fragment>;
      })}
    </>
  );
}

export function Body({ blocks, known }: { readonly blocks: readonly Block[]; readonly known: ReadonlySet<string> }) {
  return (
    <>
      {blocks.map((b, n) => {
        switch (b.kind) {
          case "heading": {
            const Tag = (["h2", "h3", "h4", "h5"] as const)[Math.min(b.level, 4) - 1] ?? "h5";
            return <Tag key={n} id={b.id} tabIndex={-1}>{b.num !== null && <><span className="rules-num">{b.num}</span>{" "}</>}{b.text}</Tag>;
          }
          case "para": return <p key={n} id={b.id ?? undefined} tabIndex={b.id === null ? undefined : -1}><Text text={b.text} known={known} /></p>;
          case "quote": return <blockquote key={n}><Text text={b.text} known={known} /></blockquote>;
          case "list": {
            const items = b.items.map((t, m) => <li key={m}><Text text={t} known={known} /></li>);
            return b.ordered ? <ol key={n}>{items}</ol> : <ul key={n}>{items}</ul>;
          }
          case "table": return (
            <div key={n} className="rules-table" role="region" aria-label="Table" tabIndex={0}>
              <table>
                <thead><tr>{b.head.map((c, m) => <th key={m} scope="col"><Text text={c} known={known} /></th>)}</tr></thead>
                <tbody>{b.rows.map((r, m) => <tr key={m}>{r.map((c, k) => <td key={k}><Text text={c} known={known} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
      })}
    </>
  );
}
