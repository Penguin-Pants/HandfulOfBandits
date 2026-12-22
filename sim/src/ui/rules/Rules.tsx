// Rules area (DEC-89): the rules text, faction sheets and glossary, all read from the committed rules
// file and the package. Deep links use the URL hash: #rules, #factions, #glossary, #rule-3-3-1.
import { Fragment, useEffect, useMemo, useState } from "react";
import { errorText, type Api, type RulesBook } from "../api.ts";
import { GOALS } from "../help/Help.tsx";
import { anchors, glossary, inline, parseRules, ruleId, searchIndex, sections, type Block } from "./markdown.ts";

export type RulesTab = "rules" | "factions" | "glossary";

/** Hash of the three tabs; any other `#rule-…` hash is a place in the rules text. */
export const TAB_HASH: Readonly<Record<RulesTab, string>> = { rules: "#rules", factions: "#factions", glossary: "#glossary" };
export const isRulesHash = (hash: string): boolean => hash === "#rules" || hash === "#factions" || hash === "#glossary" || hash.startsWith("#rule-");
const tabOf = (hash: string): RulesTab => (hash === "#factions" ? "factions" : hash === "#glossary" ? "glossary" : "rules");
const label = (id: string): string => id.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).replace("Pkk", "PKK").replace(" Of ", " of ");
const MAX_HITS = 40;

/** Inline text with bold, italic and links for each section reference that exists. */
function Text({ text, known }: { readonly text: string; readonly known: ReadonlySet<string> }) {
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

function Body({ blocks, known }: { readonly blocks: readonly Block[]; readonly known: ReadonlySet<string> }) {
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

/** Operations and Special Activities of one faction: the sub-sections of its rule sections. */
const SHEET_SECTIONS: Readonly<Record<string, { readonly ops: string; readonly sas: string }>> = { state: { ops: "3.2", sas: "4.2" }, pkk: { ops: "3.3", sas: "4.3" } };

function Sheet({ faction, secs, known }: { readonly faction: RulesBook["factions"][number]; readonly secs: ReturnType<typeof sections>; readonly known: ReadonlySet<string> }) {
  const refs = SHEET_SECTIONS[faction.id];
  const goal = GOALS[faction.id];
  const children = (parent: string) => secs.filter((s) => s.num.startsWith(`${parent}.`) && s.level === 3);
  const link = (s: { num: string; title: string }) => <li key={s.num}><a href={`#${ruleId(s.num)}`}>{s.num} {s.title}</a></li>;
  return (
    <section className="panel rules-sheet" aria-labelledby={`sheet-${faction.id}`}>
      <h2 id={`sheet-${faction.id}`} style={{ borderLeft: `.6rem solid ${faction.color}`, paddingLeft: ".6rem" }}>{faction.name}</h2>
      {goal !== undefined && <p><strong>Score.</strong> {goal.score} <a href={`#${ruleId("7.1")}`}>Scores and thresholds (7.1)</a></p>}
      {goal !== undefined && <p><strong>How to raise it.</strong> {goal.how}</p>}
      <h3>Pieces</h3>
      <table>
        <thead><tr><th scope="col">Piece</th><th scope="col">Count</th><th scope="col">Starts in</th><th scope="col">States</th></tr></thead>
        <tbody>{faction.pieces.map((p) => <tr key={p.id}><th scope="row">{label(p.id)}{p.isBase ? " (Base)" : ""}</th><td>{p.count}</td><td>{label(p.startPool)}</td><td>{p.states.length === 0 ? "None" : p.states.map(label).join(", ")}</td></tr>)}</tbody>
      </table>
      <p><a href={`#${ruleId("1.2")}`}>Components (1.2)</a></p>
      {refs !== undefined && known.has(refs.ops) && <>
        <h3>Operations <a href={`#${ruleId(refs.ops)}`}>({refs.ops})</a></h3>
        <ul>{children(refs.ops).map(link)}</ul>
        <h3>Special Activities <a href={`#${ruleId(refs.sas)}`}>({refs.sas})</a></h3>
        <ul>{children(refs.sas).map(link)}</ul>
      </>}
    </section>
  );
}

export function Rules({ api }: { readonly api: Api }) {
  const [book, setBook] = useState<RulesBook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState(() => (isRulesHash(window.location.hash) ? window.location.hash : "#rules"));
  const [query, setQuery] = useState("");
  useEffect(() => {
    let current = true;
    void api.rulesBook().then((b) => { if (current) setBook(b); }).catch((e: unknown) => { if (current) setError(errorText(e)); });
    return () => { current = false; };
  }, [api]);
  useEffect(() => {
    const on = (): void => { if (isRulesHash(window.location.hash)) setHash(window.location.hash); };
    window.addEventListener("hashchange", on);
    return () => { window.removeEventListener("hashchange", on); };
  }, []);
  const blocks = useMemo(() => (book === null ? [] : parseRules(book.markdown)), [book]);
  const secs = useMemo(() => sections(blocks), [blocks]);
  const known = useMemo(() => anchors(blocks), [blocks]);
  const terms = useMemo(() => glossary(blocks), [blocks]);
  const index = useMemo(() => searchIndex(blocks), [blocks]);
  const tab = tabOf(hash);
  // Scroll to and focus the target of a deep link once the text is on the page.
  useEffect(() => {
    if (book === null || !hash.startsWith("#rule-")) return;
    const el = document.getElementById(hash.slice(1));
    if (el === null) return;
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  }, [book, hash, tab]);
  const q = query.trim().toLowerCase();
  const hits = q === "" ? [] : index.filter((e) => e.text.toLowerCase().includes(q));
  const shownTerms = q === "" ? terms : terms.filter((t) => `${t.term} ${t.text}`.toLowerCase().includes(q));
  const tabs: readonly (readonly [RulesTab, string])[] = [["rules", "Rules"], ["factions", "Faction sheets"], ["glossary", "Glossary"]];
  const snippet = (text: string): string => { const at = text.toLowerCase().indexOf(q); return `${at > 40 ? "…" : ""}${text.slice(Math.max(0, at - 40), at + 100)}${text.length > at + 100 ? "…" : ""}`; };

  return (
    <div className="screen rules coin-theme" aria-label="Rules">
      <h1 className="coin-title">Rules</h1>
      <p className="muted">Ruleset R4, full campaign. Read from <code>docs/rules/prototype-rules.md</code>, so it matches the printed rulebook.</p>
      <nav className="campaign-nav" aria-label="Rules views">
        {tabs.map(([id, name]) => <a key={id} className="rules-tab" href={TAB_HASH[id]} aria-current={tab === id ? "page" : undefined}>{name}</a>)}
      </nav>
      <div role="search" className="row">
        <label htmlFor="rules-search">Search {tab === "glossary" ? "the glossary" : "the rules"}</label>
        <input id="rules-search" type="search" value={query} onChange={(e) => { setQuery(e.target.value); }} />
        {q !== "" && <button type="button" onClick={() => { setQuery(""); }}>Clear</button>}
      </div>
      {error !== null && <p role="alert" className="bad">The rules did not load. {error}</p>}
      {book === null && error === null && <p role="status">Loading the rules.</p>}
      {book !== null && q !== "" && tab !== "glossary" && (
        <section className="panel" aria-label="Search results" aria-live="polite">
          <h2>{hits.length === 0 ? "No match" : `${String(hits.length)} ${hits.length === 1 ? "match" : "matches"}`}{hits.length > MAX_HITS ? `, first ${String(MAX_HITS)} shown` : ""}</h2>
          <ul>
            {hits.slice(0, MAX_HITS).map((h, n) => (
              <li key={n}>{h.section !== null && <a href={`#${h.id ?? ruleId(h.section)}`}>{h.section}</a>} {snippet(h.text)}</li>
            ))}
          </ul>
        </section>
      )}
      {book !== null && tab === "rules" && (
        <div className="rules-layout">
          <nav className="panel rules-toc" aria-label="Contents">
            <h2>Contents</h2>
            <ol>
              {secs.filter((s) => s.level <= 2).map((s) => <li key={s.num} className={s.level === 1 ? "rules-toc-top" : undefined}><a href={`#${s.id}`}>{s.num} {s.title}</a></li>)}
            </ol>
          </nav>
          <article className="rules-text" aria-label="Rules text"><Body blocks={blocks} known={known} /></article>
        </div>
      )}
      {book !== null && tab === "factions" && <div className="rules-sheets">{book.factions.map((f) => <Sheet key={f.id} faction={f} secs={secs} known={known} />)}</div>}
      {book !== null && tab === "glossary" && (
        <section className="panel" aria-label="Glossary">
          {shownTerms.length === 0 ? <p>No term matches.</p> : (
            <dl className="rules-glossary">
              {shownTerms.map((t) => (
                <div key={t.term}>
                  <dt id={`term-${t.term.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{t.term}</dt>
                  <dd><Text text={t.text.replace(/\s*\(\d+(?:\.\d+)+\)[^()]*$/, ".")} known={known} /> {t.section !== null && <a href={`#${ruleId(t.section)}`}>Rule {t.section}</a>}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </div>
  );
}
