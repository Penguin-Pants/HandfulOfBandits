// Rules area (DEC-89): the rules text, faction sheets and glossary, all read from the committed rules
// file and the package. Deep links use the URL hash: #rules, #factions, #glossary, #rule-3-3-1.
import { useEffect, useMemo, useState } from "react";
import { errorText, type Api, type RulesBook } from "../api.ts";
import { GOALS } from "../help/Help.tsx";
import { RulebookPdf } from "../common/RulebookPdf.tsx";
import { Body, Text } from "./Body.tsx";
import { anchors, glossary, parseRules, ruleId, searchIndex, sections } from "./markdown.ts";

export type RulesTab = "rules" | "factions" | "glossary";

/** Hash of the three tabs; any other `#rule-…` hash is a place in the rules text. */
export const TAB_HASH: Readonly<Record<RulesTab, string>> = { rules: "#rules", factions: "#factions", glossary: "#glossary" };
export const isRulesHash = (hash: string): boolean => hash === "#rules" || hash === "#factions" || hash === "#glossary" || hash.startsWith("#rule-");
const tabOf = (hash: string): RulesTab => (hash === "#factions" ? "factions" : hash === "#glossary" ? "glossary" : "rules");
const label = (id: string): string => id.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).replace("Pkk", "PKK").replace(" Of ", " of ");
const MAX_HITS = 40;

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
      <p className="muted">The full game, edition R4. This is the text of the printed rulebook.</p>
      <div className="campaign-actions"><RulebookPdf /></div>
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
