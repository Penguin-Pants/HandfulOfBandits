// Data for the Rules screen (DEC-89): the committed rules text and the faction pieces from the
// package. Read at request time so the screen always matches the files (no generated copy).
import { fileURLToPath } from "node:url";
import { loadPackage, readPackageDir } from "../package/load.ts";
import { plainText, rulesFile } from "./rulebook.ts";
import { BAD_DATA, ServiceError } from "./service.ts";

const PACKAGE = fileURLToPath(new URL("../../../game-packages/kurdish-coin/0.1.0", import.meta.url));

export interface SheetPiece {
  readonly id: string;
  readonly count: number;
  readonly isBase: boolean;
  readonly startPool: string;
  readonly states: readonly string[];
}

export interface SheetFaction {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly pieces: readonly SheetPiece[];
}

export interface RulesBook {
  /** The rulebook without design codes: a card ID reads as the card title. */
  readonly markdown: string;
  readonly factions: readonly SheetFaction[];
}

export function rulesBook(): RulesBook {
  const loaded = loadPackage(readPackageDir(PACKAGE));
  if (!loaded.ok) throw new ServiceError(500, BAD_DATA, loaded.issues);
  return {
    markdown: rulesFile().split("\n").map((line) => plainText(loaded.ruleset, line)).join("\n"),
    factions: loaded.data.factions.map((f) => ({
      id: f.id,
      name: f.name,
      color: f.color,
      pieces: loaded.data.pieces.filter((p) => p.faction === f.id).map((p) => ({ id: p.id, count: p.count, isBase: p.isBase, startPool: p.startPool, states: p.states ?? [] })),
    })),
  };
}
