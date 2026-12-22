// Bot names on screen. A saved game and an experiment store the player ID ("S-CON@4"); a player sees a
// name that says how the bot plays.
const BOTS: Readonly<Record<string, readonly [name: string, plan: string]>> = {
  "S-POL": ["Politics first", "Builds Support in high-Pop spaces with Police, Control and Civic Action. It protects Legitimacy."],
  "S-MIL": ["Military first", "Finds Guerrillas and removes PKK Bases. It then turns the cleared spaces toward Support."],
  "S-CON": ["Containment", "Stops PKK Bases, PKK Control and Agitation. It keeps a safe group of spaces at Support."],
  "S-ADAPT": ["Balanced", "Weighs its own score, the PKK score and later gains at each decision. It also tests a likely PKK reply."],
  "S-FLOW": ["Rule sheet with look-ahead", "Follows a fixed list of priorities, then tests the best plays before it chooses."],
  "S-SEARCH": ["Deep look-ahead", "Tests several turns of play before each card choice."],
  "S-SIEGE": ["Siege", "A test bot that finds the Guerrillas that guard a PKK Base, then attacks the Base."],
  "S-SPEND": ["Big spender", "A test bot like Politics first that avoids saved-up Resources."],
  "P-POL": ["Politics first", "Gains Bases or Control, then uses Agitation to build Opposition."],
  "P-EXP": ["Expansion", "Moves into high-Pop spaces and builds a wide network."],
  "P-SURV": ["Survival", "Protects Guerrillas, Resources and camps. It turns them into score near the end of the game."],
  "P-ADAPT": ["Balanced", "Weighs Opposition, Bases and lower State Support at each decision. It also tests a likely State reply."],
  "P-FLOW": ["Rule sheet", "Follows a fixed list of priorities. It does not look ahead."],
  "P-SEARCH": ["Deep look-ahead", "Tests several turns of play before each card choice."],
  "P-SHIELD": ["Base guard", "Builds Opposition and keeps a hidden Guerrilla with each Base."],
};

/** "Containment" for "S-CON@4". With `version`, "Containment, version 4": a comparison of runs needs it. */
export function botName(id: string, version = false): string {
  const [key = id, number] = id.split("@");
  const name = BOTS[key]?.[0] ?? `Test bot ${key.replace(/^[SP]-/, "").toLowerCase().replaceAll("-", " ")}`;
  return version && number !== undefined ? `${name}, version ${number}` : name;
}

/** How the bot plays, or null for a bot with no text. */
export const botPlan = (id: string): string | null => BOTS[id.split("@")[0] ?? id]?.[1] ?? null;
