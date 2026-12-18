// Package IDs the Kurdish COIN handlers read (DEC-52). Handlers are procedures (DEC-02) written for
// these IDs; every number they use is a parameter. One place to change if the package renames an ID.
export const FACTION = { state: "state", pkk: "pkk" } as const;
export const PIECE = {
  troops: "troops",
  police: "police",
  guards: "guards",
  stateBase: "stateBase",
  guerrilla: "guerrilla",
  pkkBase: "pkkBase",
} as const;
export const FACE = { underground: "underground", active: "active" } as const;
export const MARKER = {
  stateHarm: "stateHarm",
  pkkHarm: "pkkHarm",
  disputedHarm: "disputedHarm",
  coercion: "coercion",
  displacement: "displacement",
  reception: "reception",
  covert: "covert",
  office: "office",
  europeBan: "europeBan",
  leadership: "leadership",
} as const;
export const TRACK = {
  legitimacy: "legitimacy",
  emergencyRule: "emergencyRule",
  europe: "europe",
  syria: "posture.syria",
  kdp: "posture.kdp",
  puk: "posture.puk",
  iran: "posture.iran",
} as const;
export const FLAG = { law3175: "law3175" } as const;
export const TAG = { noLandLinks: "noLandLinks", noPieces: "noPieces", eventsOnly: "eventsOnly", receptionTarget: "receptionTarget", rallyAtSupport: "rallyAtSupport" } as const;
export const TERRAIN = { mountain: "mountain", plain: "plain", city: "city" } as const;
export const EMERGENCY = { martialLaw: "martialLaw", ohal: "ohal", ohalExtendedPowers: "ohalExtendedPowers", normalizing: "normalizing" } as const;
export const POSTURE = { host: "host", tolerant: "tolerant", restricted: "restricted", hostile: "hostile", aligned: "aligned" } as const;
/** Iran: a host box whose posture only Events move; no Rally Base, Extort, Diplomacy or Host Pressure (doc 56 IR-10, DEC-103, DEC-105). */
export const IRAN_BOX = "iran";
/** External box -> its host posture track (research 07 s5; Iran: doc 56 IR-10, DEC-103). */
export const HOST_OF: Readonly<Record<string, string>> = { "syria-bekaa": TRACK.syria, "kdp-zone": TRACK.kdp, "puk-zone": TRACK.puk, [IRAN_BOX]: TRACK.iran };
export const SYRIA_BOX = "syria-bekaa";
/** Press prosecutions Momentum space (DK-050). */
export const PRESS_SPACE = "diyarbakir-city";
export const EUROPE_SPACE = "europe";
/** DK-059 (Bingöl Road Killings) places the PKK Restraint Broken marker here (doc 33 s2.2). */
export const BINGOL_TUNCELI = "bingol-tunceli";
/** Stored packages from before DD-22 (13 spaces) keep this space and the Cross-Border origins below. */
export const LEGACY_BINGOL_MUS = "bingol-mus";
export const LEGACY_CROSS_BORDER_ORIGINS = ["hakkari", "botan"] as const;
export const FLAG_VACUUM = "northernIraqVacuum";
/** Set by the Capture Always line (DK-093; 07 s5.2 item 5). */
export const FLAG_CAPTURED = "captured";
export const OPTION = { syriaMarchRestricted: "syriaMarchRestricted" } as const;
/** Actions the atrocity test checks (research 06 s8 item 1; stop rule 3). */
export const HARMFUL_ACTIONS: readonly string[] = ["pkk.strike-collaborators", "state.village-clearance", "state.covert-action"];
