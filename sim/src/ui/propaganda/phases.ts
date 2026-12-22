// Player-facing text for each Propaganda phase (research 05 s6). Keys are sequence.yaml phase IDs;
// an unknown ID shows its ID only.
export interface PhaseGuide {
  readonly title: string;
  readonly what: string;
  readonly you: string;
}

export const PHASE_GUIDE: Readonly<Record<string, PhaseGuide>> = {
  victory: { title: "Victory", what: "Check both victory scores and Harm counts. Skipped in the first Propaganda round.", you: "Nothing to choose. Press Advance." },
  resources: { title: "Resources", what: "State gets 8 + Legitimacy / 2 + Pop of controlled Mountain or Plain spaces with a State Base. PKK gets income from Bases, Leadership and Europe. Maximum 50. No income in the final round.", you: "Nothing to choose. Press Advance." },
  upkeep: { title: "Upkeep", what: "The State pays 1 Resource per 2 Village Guards on the map, rounded up.", you: "If the State can pay, press Advance. If not, select spaces and remove Guards until it can." },
  legitimacy: { title: "Legitimacy and Emergency Rule", what: "Legitimacy drains for Emergency Rule, new Displacement, Reception, Disputed Harm and Covert exposure, then gains are applied.", you: "The State may move Emergency Rule one step, or press Advance to keep it." },
  legalPolitics: { title: "Legal Politics", what: "From C3. The State may file a closure case. Then the game applies these steps by itself: a pending case bans the party, a banned party returns as a successor with fewer Offices, and Offices are placed or removed toward the limit (Open 4, Prosecuted 3). At the limit, the prosecutor files a case. Then the ceasefire step: the State may accept a declared ceasefire, and either faction may leave Reciprocal Restraint. A ceasefire never ends the game.", you: "State: file a closure case, or press Advance." },
  civicAction: { title: "Civic Action (State)", what: "The State spends Resources in spaces it Controls with Troops and Police. Total spend is at most half of Legitimacy.", you: "Select spaces, enter the spends, then Spend. Or press Advance to spend nothing." },
  agitation: { title: "Agitation (PKK)", what: "The PKK spends Resources in spaces with a PKK Base or PKK Control.", you: "Select spaces on the map, then preview your spend." },
  redeploy: { title: "Redeploy", what: "State moves Troops to Cities or State Bases and Police to spaces it Controls. PKK then moves Guerrillas to adjacent PKK Bases. Troops in Iraq must leave.", you: "Click a map space for the origin, then click its destination, then choose Add route. Repeat for each route, then choose Redeploy pieces." },
  reset: { title: "Reset", what: "Remove one Coercion per space, flip all Guerrillas Underground, discard Momentum and Restraint Broken, advance the Campaign and reveal the next card.", you: "Nothing to choose. Press Advance." },
};

export function guideOf(phase: string): PhaseGuide {
  return PHASE_GUIDE[phase] ?? { title: phase, what: "", you: "" };
}

/** "Civic Action" for "Civic Action (State)": the title without the faction note. */
export const stepName = (phase: string): string => guideOf(phase).title.replace(/ \(.*\)$/, "");

/** Steps where the player has a choice, with the words for skipping it (playtest S1). */
const SKIP: Readonly<Record<string, string>> = { civicAction: "spend nothing", agitation: "spend nothing", legitimacy: "keep Emergency Rule as it is" };

/** The question to ask before Advance skips the open step's choice, or null when it has none. */
export function skipQuestion(phase: string, emergencyMoves: readonly string[]): string | null {
  const what = SKIP[phase];
  if (what === undefined || (phase === "legitimacy" && emergencyMoves.length === 0)) return null;
  return `Skip ${stepName(phase)} and ${what}?`;
}
