import { useEffect, useRef, useState } from "react";
import { errorText, type Api, type PackageSummary, type SeatPlayer, type SessionRow, type VariantCheck } from "../api.ts";
import { RulebookPdf } from "../common/RulebookPdf.tsx";
import { botName, botPlan } from "../common/players.ts";
import { variantName } from "../common/variants.ts";
import { SIGNAL_QUESTION, SIGNAL_SETTING, signalEnabled } from "../propaganda/SignalPrompt.tsx";
import { changeText } from "../setup/Setup.tsx";
import { words } from "../common/names.ts";
import { FanMark } from "./FanMark.tsx";
import { SavedGames } from "./SavedGames.tsx";
import { startBlockers } from "./start-rule.ts";

export interface HomeProps {
  readonly api: Api;
  readonly onOpen: (sessionId: string) => void;
  readonly onCheck: (pkg: PackageSummary) => void;
  readonly onSetup: (pkg: PackageSummary, scenarioId: string) => void;
  readonly onRules: () => void;
  readonly initialView?: "home" | "new";
}

const steps = ["Campaign", "Sides", "Rules", "Review"] as const;
const firstScenario = (pkg: PackageSummary | undefined): string => pkg?.scenarios.find((s) => s.blockedBy.length === 0)?.id ?? pkg?.scenarios[0]?.id ?? "";
const ruleLabels: Readonly<Record<string, string>> = { hotPursuit: "State hot pursuit in the KDP zone", syriaMarchRestricted: "PKK March into Restricted Syria–Bekaa" };
// Scoring lines per faction for the home cards (research 09 s1; victory.yaml scores).
const factionNotes: Readonly<Record<string, readonly { readonly id: string; readonly name: string; readonly text: string }[]>> = {
  "kurdish-coin": [
    { id: "state", name: "State", text: "Scores Support (Active Support counts double) plus Legitimacy." },
    { id: "pkk", name: "PKK", text: "Scores Opposition (Active Opposition counts double) plus domestic PKK Bases." },
  ],
};
const savedOn = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); };

/** The name of a game that the player does not name: "Full campaign (1984-1999), seed 7". */
const gameName = (scenario: string, variant: string, seed: string): string => `${scenario}${variant === "" ? "" : `, ${variantName(variant)}`}, seed ${seed}`;

interface SetupChoices {
  readonly dir: string;
  readonly scenarioId: string;
  readonly variant: string;
  readonly options: Record<string, string | number>;
  readonly seed: string;
  readonly name: string;
  readonly bot: string;
}

const defaults: SetupChoices = { dir: "", scenarioId: "", variant: "", options: {}, seed: "1", name: "", bot: "" };

export function Home({ api, onOpen, onCheck, onSetup, onRules, initialView = "home" }: HomeProps) {
  const [view, setView] = useState<"home" | "new" | "guide" | "saved">(initialView);
  const [step, setStep] = useState(0);
  const [packages, setPackages] = useState<PackageSummary[]>([]);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [players, setPlayers] = useState<SeatPlayer[]>([]);
  const [config, setConfig] = useState(defaults);
  const [signal, setSignal] = useState(signalEnabled);
  const [setupState, setSetupState] = useState<{ ready: boolean; error?: string }>({ ready: false });
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const requestInFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const [setupAttempt, setSetupAttempt] = useState(0);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [variantCheck, setVariantCheck] = useState<VariantCheck | null>(null);
  const { dir, scenarioId, variant, options, seed, name, bot } = config;

  useEffect(() => {
    let current = true;
    void Promise.all([api.packages(), api.seatPlayers()]).then(([list, bots]) => {
      if (!current) return;
      const first = list[0];
      setPackages(list);
      setPlayers(bots);
      setConfig({ ...defaults, dir: first?.dir ?? "", scenarioId: firstScenario(first), bot: bots.find((p) => p.recommended === true)?.id ?? "" });
      setSetupState({ ready: true });
    }).catch((e: unknown) => { if (current) setSetupState({ ready: false, error: `The game setup did not load. ${errorText(e)}` }); });
    return () => { current = false; };
  }, [api, setupAttempt]);

  useEffect(() => {
    let current = true;
    void api.sessions().then((rows) => { if (current) setSessions(rows); })
      .catch((e: unknown) => { if (current) setSessionError(errorText(e)); });
    return () => { current = false; };
  }, [api, sessionAttempt]);

  useEffect(() => {
    if (variant === "") return;
    let current = true;
    void api.checkVariant({ dir, name: variant }).then((check) => {
      if (current) setVariantCheck(check);
    }).catch(() => { if (current) setVariantCheck(null); });
    return () => { current = false; };
  }, [api, dir, variant]);

  useEffect(() => { if (moved.current) heading.current?.focus(); }, [view, step]);

  const pkg = packages.find((p) => p.dir === dir);
  const scenario = pkg?.scenarios.find((s) => s.id === scenarioId);
  const seat = players.find((p) => p.id === bot);
  const latest = sessions?.find((session) => session.status === "active");
  const variantSetup = variantCheck?.setup;
  const warnings = pkg?.issues.filter((i) => i.level === "warning").length ?? 0;
  const blockers = startBlockers(pkg, scenarioId, seed);
  const placeholder = gameName(scenario?.title ?? scenarioId, variant, seed);
  const sideText = seat === undefined ? "You play both sides." : `You play ${seat.faction === "state" ? "PKK" : "State"}. The bot plays ${seat.faction === "state" ? "State" : "PKK"}.`;
  const startingDisabled = !setupState.ready || starting || blockers.length > 0;
  const change = (patch: Partial<SetupChoices>): void => { setConfig((old) => ({ ...old, ...patch })); setError(null); };

  function show(next: typeof view): void {
    moved.current = true;
    setError(null);
    if (next === "guide") setStep(0);
    setView(next);
  }

  function goTo(next: number): void {
    moved.current = true;
    setStep(next);
  }

  async function start(useDefaults = false): Promise<void> {
    const first = packages[0];
    const draft: SetupChoices = useDefaults
      ? { ...defaults, dir: first?.dir ?? "", scenarioId: firstScenario(first), bot: players.find((p) => p.recommended === true)?.id ?? "" }
      : config;
    if (requestInFlight.current || !setupState.ready || startBlockers(packages.find((p) => p.dir === draft.dir), draft.scenarioId, draft.seed).length > 0) return;
    requestInFlight.current = true;
    setStarting(true);
    setError(null);
    try {
      const opponent = players.find((p) => p.id === draft.bot);
      const created = await api.createSession({
        dir: draft.dir, scenarioId: draft.scenarioId, seed: Number(draft.seed),
        name: draft.name || gameName(packages.find((p) => p.dir === draft.dir)?.scenarios.find((s) => s.id === draft.scenarioId)?.title ?? draft.scenarioId, draft.variant, draft.seed), options: draft.options,
        ...(opponent === undefined ? {} : { seats: { [opponent.faction]: opponent.id } }),
        ...(draft.variant === "" ? {} : { variant: draft.variant }),
      });
      onOpen(created.sessionId);
    } catch (e) {
      setError(errorText(e));
    } finally {
      requestInFlight.current = false;
      setStarting(false);
    }
  }

  const campaign = <div className="campaign-fields">
    {packages.length > 1 ? <label>Game data
      <select value={dir} onChange={(e) => {
        const next = packages.find((p) => p.dir === e.target.value);
        setVariantCheck(null);
        change({ dir: e.target.value, scenarioId: firstScenario(next), variant: "", options: {} });
      }}>{packages.map((p) => <option key={p.dir} value={p.dir}>{p.title ?? p.packageId ?? p.dir} {p.version}</option>)}</select>
    </label> : pkg && <p className="muted">{pkg.title ?? pkg.packageId} {pkg.version}</p>}
    {(pkg?.scenarios.length ?? 0) > 1 ? <label>Scenario
      <select value={scenarioId} onChange={(e) => {
        setVariantCheck(null);
        change({ scenarioId: e.target.value, variant: "", options: {} });
      }}>
        {pkg?.scenarios.map((s) => <option key={s.id} value={s.id}>{s.title}{s.blockedBy.length > 0 ? " (blocked)" : ""}</option>)}
      </select>
    </label> : scenario && <p><strong>{scenario.title}</strong></p>}
    {pkg && <label>Starting setup
      <select aria-label="Setup variant" value={variant} onChange={(e) => { setVariantCheck(null); change({ variant: e.target.value, options: {} }); }}>
        <option value="">Standard setup</option>
        {pkg.variants.filter((v) => v.scenario === null || v.scenario === scenarioId).map((v) =>
          <option key={v.name} value={v.name} disabled={!v.ok}>Test setup: {variantName(v.name)}{v.ok ? "" : " (has errors)"}</option>)}
      </select>
    </label>}
    {variantCheck !== null && variantSetup != null && variantCheck.changes.length > 0 && <details>
      <summary>Changes from standard setup ({variantCheck.changes.length})</summary>
      <ul>{variantCheck.changes.map((item, index) => <li key={index}>{changeText(item, variantSetup)}</li>)}</ul>
    </details>}
  </div>;

  const sides = <div className="campaign-fields">
    {players.length > 0 && <label>Opponent
      <select aria-label="Opponent" value={bot} onChange={(e) => { change({ bot: e.target.value }); }}>
        <option value="">Play both sides (no bot)</option>
        {(["state", "pkk"] as const).map((faction) => {
          const group = players.filter((p) => p.faction === faction);
          return group.length > 0 && <optgroup key={faction} label={faction === "state" ? "Play PKK against a State bot" : "Play State against a PKK bot"}>
            {group.map((p) => <option key={p.id} value={p.id}>{botName(p.id)}{p.recommended === true ? " (recommended)" : ""}</option>)}
          </optgroup>;
        })}
      </select>
    </label>}
    <p>{sideText}</p>
    {seat && <p className="muted">{botPlan(seat.id) ?? seat.description}</p>}
  </div>;

  const ruleValues = Object.entries(pkg?.options ?? {});
  const ruleChoice = (key: string): string => String(options[key] ?? "Standard rule");
  const rules = <div className="campaign-fields">
    {ruleValues.length === 0 && <p>This game has no rule choices.</p>}
    {ruleValues.map(([key, values]) => <div className="campaign-fields" key={key}>
      <label>{ruleLabels[key] ?? words(key)}
        <select value={options[key] === undefined ? "" : String(options[key])} onChange={(e) => {
          const value = values.find((item) => String(item) === e.target.value);
          const next = Object.fromEntries(Object.entries(options).filter(([option]) => option !== key));
          if (value !== undefined) next[key] = value;
          change({ options: next });
        }}>
          <option value="">Standard rule</option>
          {values.map((v) => <option key={String(v)} value={String(v)}>{v === "allow" ? "Allow" : v === "deny" ? "Deny" : v}</option>)}
        </select>
      </label>
      {key === "hotPursuit" && <p className="muted">Allow uses the early-campaign exception for up to three Troops when the rule permits it.</p>}
      {key === "syriaMarchRestricted" && <p className="muted">Allow costs one extra Resource and Activates the group. Deny limits March to Host or Tolerant posture.</p>}
    </div>)}
  </div>;

  const playtest = <div className="campaign-fields">
    <label>Game name <input value={name} placeholder={placeholder} onChange={(e) => { change({ name: e.target.value }); }} /></label>
    <div className="campaign-actions">
      <label>Seed <input inputMode="numeric" value={seed} onChange={(e) => { change({ seed: e.target.value }); }} /></label>
      <button type="button" onClick={() => { change({ seed: String(Math.floor(Math.random() * 1_000_000_000)) }); }}>Generate seed</button>
    </div>
    <p className="muted">Use the same seed and setup to repeat the starting conditions.</p>
    <label className="campaign-check">
      <input type="checkbox" checked={signal} onChange={(e) => { setSignal(e.target.checked); localStorage.setItem(SIGNAL_SETTING, e.target.checked ? "on" : "off"); }} />
      Ask each Propaganda round: {SIGNAL_QUESTION}
    </label>
    <p className="muted">This preference applies to this browser.</p>
  </div>;

  const tools = pkg && <div className="campaign-fields">
    <div className="campaign-actions">
      <button type="button" onClick={() => { onCheck(pkg); }}>Check the game data: {pkg.issues.filter((i) => i.level === "error").length} errors, {warnings} warnings</button>
      <button type="button" disabled={scenario === undefined} onClick={() => { onSetup(pkg, scenarioId); }}>Setup editor</button>
    </div>
    {pkg.assumptions.length > 0 && <details><summary>Rules that the printed text left open, and how the app plays them ({pkg.assumptions.length})</summary>
      <ul>{pkg.assumptions.map((a) => <li key={a.id}>{a.text}{/[.!?]$/.test(a.text) ? "" : "."}{a.status === "accepted" ? "" : a.status === "replaced" ? " (This replaced an earlier rule.)" : ` (${words(a.status)})`}</li>)}</ul>
    </details>}
  </div>;

  const gameReview = <dl className="campaign-summary">
    <div><dt>Campaign</dt><dd>{scenario?.title ?? "Choose a scenario"}</dd></div>
    <div><dt>Starting setup</dt><dd>{variant === "" ? "Standard setup" : variantName(variant)}</dd></div>
    <div><dt>Sides</dt><dd>{sideText}{seat && ` Bot: ${botName(seat.id)}.`}</dd></div>
    {ruleValues.map(([key]) => <div key={key}><dt>{ruleLabels[key] ?? words(key)}</dt><dd>{ruleChoice(key)}</dd></div>)}
    <div><dt>Seed</dt><dd>{seed}</dd></div>
    <div><dt>Name</dt><dd>{name || placeholder}</dd></div>
    <div><dt>Playtest prompt</dt><dd>{signal ? "On" : "Off"}</dd></div>
  </dl>;

  const notes = (pkg?.packageId != null ? factionNotes[pkg.packageId] : undefined) ?? [];
  const playable = pkg?.scenarios.filter((s) => !s.testOnly) ?? [];
  const latestScenario = pkg?.scenarios.find((s) => s.id === latest?.scenario_id)?.title ?? latest?.scenario_id;
  const latestBots = Object.values(latest === undefined ? {} : (JSON.parse(latest.seats === "" ? "{}" : latest.seats) as Record<string, string>));

  return <main className="screen campaign-screen coin-theme">
    <nav className="campaign-nav campaign-actions" aria-label="Campaign navigation">
      <button type="button" aria-current={view === "home" ? "page" : undefined} disabled={starting} onClick={() => { show("home"); }}>Campaign home</button>
      <button type="button" aria-current={view === "new" || view === "guide" ? "page" : undefined} disabled={starting} onClick={() => { show("new"); }}>New game</button>
      <button type="button" aria-current={view === "saved" ? "page" : undefined} disabled={starting} onClick={() => { show("saved"); }}>Saved games</button>
      <button type="button" disabled={starting} onClick={onRules}>Rules</button>
    </nav>
    {view === "home" && <>
      <section className="campaign-hero">
        <ul className="campaign-strip" aria-label="Game facts"><li>1984 to 1999</li><li>2 players</li>{pkg !== undefined && <li>Rules data version {pkg.version ?? "unknown"}</li>}<li>Unofficial COIN-style fan game</li></ul>
        <div>
          <FanMark />
          <p className="campaign-kicker">State vs PKK</p>
          <h1 ref={heading} tabIndex={-1}>A Handful of Bandits</h1>
          {scenario && <p>{scenario.title}</p>}
          {latest && <p>Continue <strong>{latest.name}</strong>.</p>}
          <div className="campaign-actions">
            {latest && <button className="campaign-primary" type="button" onClick={() => { onOpen(latest.session_id); }}>Continue</button>}
            <button className={latest ? undefined : "campaign-primary"} type="button" onClick={() => { show("new"); }}>Start a new game</button>
          </div>
        </div>
      </section>
      {(latest !== undefined || notes.length > 0) && <div className="campaign-cards">
        {latest !== undefined && <article className="campaign-card campaign-card-save">
          <h2><span>Latest save</span></h2>
          <div>
            <p><strong>{latest.name}</strong></p>
            <p className="campaign-mono">{latestScenario} · seed {latest.seed}</p>
            <p className="campaign-mono">Saved {savedOn(latest.updated_at)}{latestBots.length > 0 && ` · bot: ${latestBots.map((id) => botName(id)).join(", ")}`}</p>
          </div>
        </article>}
        {notes.map((n) => <article key={n.id} className={`campaign-card campaign-card-${n.id}`}>
          <h2><span>{n.name}</span></h2>
          <div><p>{n.text}</p></div>
        </article>)}
      </div>}
      {playable.length > 0 && <section className="campaign-scenarios" aria-label="Scenarios">
        <h2>Scenarios</h2>
        <div className="campaign-cards">{playable.map((s) => <article key={s.id} className="campaign-card">
          <h2><span>{s.title}</span></h2>
          <div>
            {s.blockedBy.length > 0 && <p className="campaign-mono">Blocked: {s.blockedBy.length} errors</p>}
            <button type="button" disabled={s.blockedBy.length > 0} onClick={() => { setVariantCheck(null); change({ scenarioId: s.id, variant: "", options: {} }); show("new"); }}>Use this scenario</button>
          </div>
        </article>)}</div>
      </section>}
      <section className="panel campaign-panel" aria-label="Printed rulebook">
        <h2>Printed rulebook</h2>
        <p>Make a PDF of the current rules and cards, to read on paper.</p>
        <div className="campaign-actions"><RulebookPdf /></div>
      </section>
      <footer className="campaign-foot">
        <span>Unofficial fan prototype. Not affiliated with GMT Games.</span>
        <span>Photo: PKK guerrillas, 1990s (engelsbergideas.com)</span>
      </footer>
    </>}
    {(view === "home" || view === "saved") && sessionError !== null && <div className="campaign-actions">
      <p className="bad" role="alert">The saved games did not load. {sessionError}</p>
      <button type="button" onClick={() => { setSessionError(null); setSessionAttempt((attempt) => attempt + 1); }}>Retry saved games</button>
    </div>}
    {view === "saved" && <section className="panel campaign-panel">
      <h1 ref={heading} tabIndex={-1}>Saved games</h1>
      {sessions !== null ? <SavedGames api={api} sessions={sessions} packages={packages} onOpen={onOpen} onDeleted={(id) => { setSessions((rows) => rows?.filter((row) => row.session_id !== id) ?? null); }} />
        : sessionError === null && <p role="status">Loading saved games…</p>}
    </section>}
    {(view === "new" || view === "guide") && <section className="panel campaign-panel" aria-label="New session">
      <h1 ref={heading} tabIndex={-1}>{view === "new" ? "New game" : `Guided setup · ${steps[step] ?? "Review"}`}</h1>
      {!setupState.ready && (setupState.error === undefined ? <p role="status">Loading game setup…</p>
        : <div className="campaign-actions"><p className="bad" role="alert">{setupState.error}</p>
          <button type="button" onClick={() => { setSetupState({ ready: false }); setSetupAttempt((attempt) => attempt + 1); }}>Retry game setup</button></div>)}
      {setupState.ready && <fieldset className="campaign-form" disabled={starting}>
        {view === "new" ? <>
          <div className="campaign-grid">
            <section><h2>Campaign</h2>{campaign}</section>
            <section><h2>Sides</h2>{sides}</section>
          </div>
          <details className="campaign-advanced"><summary>Advanced options</summary>
            <div className="campaign-fields">
              <h2>Rule choices</h2>{rules}
              <h2>Playtest settings</h2>{playtest}
              {tools && <><h2>Tools for the designer</h2>{tools}</>}
            </div>
          </details>
        </> : <>
          <ol className="campaign-steps" aria-label="Setup progress">{steps.map((label, index) =>
            <li key={label} aria-current={index === step ? "step" : undefined}>
              <button type="button" disabled={index >= step} onClick={() => { goTo(index); }}>{label}</button>
            </li>)}
          </ol>
          {step === 0 && campaign}
          {step === 1 && sides}
          {step === 2 && rules}
          {step === 3 && <>
            {gameReview}
            <details className="campaign-advanced"><summary>Playtest settings</summary>{playtest}</details>
            {tools && <details className="campaign-advanced"><summary>Tools for the designer</summary>{tools}</details>}
          </>}
        </>}
        {blockers.length > 0 && <p className="bad">{blockers.join(" ")}</p>}
        {error !== null && <p className="bad" role="alert">{error}</p>}
        <div className="campaign-actions">
          {view === "new" ? <>
            <button type="button" className="campaign-primary" disabled={startingDisabled} onClick={() => void start()}>{starting ? "Starting…" : "Start game"}</button>
            <button type="button" onClick={() => { show("guide"); }}>Guided setup</button>
          </> : <>
            <button type="button" onClick={() => { if (step === 0) show("new"); else goTo(step - 1); }}>{step === 0 ? "Exit guide" : "Back"}</button>
            {step < 3 ? <button type="button" className="campaign-primary" onClick={() => { goTo(step + 1); }}>Next · {steps[step + 1]}</button>
              : <button type="button" className="campaign-primary" disabled={startingDisabled} onClick={() => void start()}>{starting ? "Starting…" : "Start game"}</button>}
            {step === 0 && <button type="button" disabled={startBlockers(packages[0], firstScenario(packages[0]), defaults.seed).length > 0} onClick={() => void start(true)}>Start with defaults</button>}
          </>}
        </div>
      </fieldset>}
    </section>}
  </main>;
}
