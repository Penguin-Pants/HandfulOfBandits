// UI shell (11 P2-13; 08 s2): Home, package check and play screens.
import { useEffect, useState } from "react";
import type { Api, PackageSummary } from "./api.ts";
import { PackageCheck } from "./check/PackageCheck.tsx";
import { MenuBar, type Menu } from "./common/MenuBar.tsx";
import { Experiments } from "./experiments/Experiments.tsx";
import { Home } from "./home/Home.tsx";
import { Metrics } from "./metrics/Metrics.tsx";
import { Play } from "./play/Play.tsx";
import { isRulesHash, Rules } from "./rules/Rules.tsx";
import { Review } from "./review/Review.tsx";
import { Setup } from "./setup/Setup.tsx";
import { StateViewer } from "./state-viewer/StateViewer.tsx";

type Screen =
  | { readonly name: "home"; readonly view?: "new" }
  | { readonly name: "check"; readonly pkg: PackageSummary }
  | { readonly name: "play"; readonly sessionId: string }
  | { readonly name: "review" }
  | { readonly name: "metrics" }
  | { readonly name: "rules" }
  | { readonly name: "experiments" }
  | { readonly name: "setup"; readonly pkg: PackageSummary; readonly scenarioId: string }
  | { readonly name: "state"; readonly sessionId: string; readonly before: string | null; readonly after: string; readonly back: Screen };

export function App({ api }: { readonly api: Api }) {
  const [screen, setScreen] = useState<Screen>(() => (isRulesHash(window.location.hash) ? { name: "rules" } : { name: "home" }));
  const [homeVisit, setHomeVisit] = useState(0);
  const home = (): void => { setHomeVisit((visit) => visit + 1); setScreen({ name: "home" }); };
  const rules = (): void => { if (!isRulesHash(window.location.hash)) window.location.hash = "#rules"; setScreen({ name: "rules" }); };
  const newGame = (): void => { setScreen({ name: "home", view: "new" }); };
  const review = (): void => { setScreen({ name: "review" }); };
  // The URL hash and the Rules screen stay in step: Back from Rules leaves it, and leaving Rules clears its hash.
  useEffect(() => {
    const on = (): void => { setScreen((old) => (isRulesHash(window.location.hash) ? (old.name === "rules" ? old : { name: "rules" }) : old.name === "rules" ? { name: "home" } : old)); };
    window.addEventListener("hashchange", on);
    return () => { window.removeEventListener("hashchange", on); };
  }, []);
  useEffect(() => {
    if (screen.name !== "rules" && isRulesHash(window.location.hash)) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [screen]);
  // F opens Feedback review from every screen, except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      if (t !== null && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable)) return;
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) review();
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, []);
  /** The screens menu; Play adds its game items to the same menu. */
  const screens: Menu["items"] = [
    { label: "Home", onSelect: home },
    { label: "Rules", onSelect: rules },
    { label: "Feedback review", shortcut: "F", onSelect: review },
    { label: "Scores per round", onSelect: () => { setScreen({ name: "metrics" }); } },
    { label: "Experiment reports", onSelect: () => { setScreen({ name: "experiments" }); } },
  ];
  return (
    <>
      {screen.name !== "play" && <MenuBar theme="coin" menus={[{ label: "Game", items: screens }]} status={<span className="menubar-title">A Handful of Bandits</span>} />}
      {screen.name === "home" && <Home key={homeVisit} api={api} onRules={rules} {...(screen.view === undefined ? {} : { initialView: screen.view })} onOpen={(sessionId) => { setScreen({ name: "play", sessionId }); }} onCheck={(pkg) => { setScreen({ name: "check", pkg }); }} onSetup={(pkg, scenarioId) => { setScreen({ name: "setup", pkg, scenarioId }); }} />}
      {screen.name === "setup" && <Setup api={api} pkg={screen.pkg} scenarioId={screen.scenarioId} onBack={newGame} />}
      {screen.name === "check" && <PackageCheck pkg={screen.pkg} onBack={newGame} />}
      {screen.name === "play" && (
        <Play api={api} sessionId={screen.sessionId} screens={screens} onExit={home} onOpenState={(before, after) => { setScreen({ name: "state", sessionId: screen.sessionId, before, after, back: screen }); }} />
      )}
      {screen.name === "review" && <Review api={api} onOpenState={(sessionId, hash) => { setScreen({ name: "state", sessionId, before: null, after: hash, back: screen }); }} />}
      {screen.name === "rules" && <Rules api={api} />}
      {screen.name === "metrics" && <Metrics api={api} />}
      {screen.name === "experiments" && <Experiments api={api} onOpen={(sessionId) => { setScreen({ name: "play", sessionId }); }} />}
      {screen.name === "state" && <StateViewer api={api} sessionId={screen.sessionId} before={screen.before} after={screen.after} onBack={() => { setScreen(screen.back); }} />}
    </>
  );
}
