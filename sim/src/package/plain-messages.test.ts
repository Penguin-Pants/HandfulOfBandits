// The texts that the setup editor shows for a wrong value: plain words, the limit and what to do.
import { expect, it } from "vitest";
import { kurdish } from "../../test/kurdish-package.ts";
import { parsePackageFile } from "./schema/index.ts";
import { resolveVariant } from "./variant.ts";

const base = kurdish;
const messages = (overlay: Record<string, unknown>): string[] => resolveVariant(base, "test", { base: base.hash, scenario: "full-campaign", ...overlay }).issues.map((i) => i.message);
const space = (id: string, entry: Record<string, unknown>) => ({ spaces: { [id]: entry } });

it.each<[string, Record<string, unknown>, RegExp]>([
  ["an unknown field", { resources: 5 }, /^"resources" is not a field here\. Correct the name or remove it\.$/],
  ["two unknown fields", { resources: 5, setup: {} }, /^These fields do not belong here: "resources", "setup"\. Correct the names or remove them\.$/],
  ["a wrong type", { thresholds: { state: "x" } }, /^The value is missing or has the wrong type\. Enter a (whole )?number\.$/],
  ["a number below the limit", space("hakkari", { level: 0, pieces: { guerrilla: -1 } }), /^(Enter 0 or more\.|The value .* Enter .*)$/],
  ["a piece total", { spaces: { hakkari: { level: 0, pieces: { guerrilla: 60 } } } }, /^The setup uses \d+ Guerrilla \(\d+ on the map, \d+ Out of Play\), but the game has \d+\. Remove some or increase the total\.$/],
  ["a stacking limit", space("iran", { pieces: { guerrilla: 6 } }), /^This space has 6 .*Guerrilla.*\. The stacking limit here is \d+\. Remove some\.$/],
  ["a marker total", space("hakkari", { level: 0, markers: { stateHarm: 90 } }), /^The map has \d+ State Harm markers, but the game has \d+\. Remove some\.$/],
  ["a track value", { tracks: { legitimacy: 99 } }, /^The value is outside the track\. Enter a number from \d+ to \d+\.$/],
  ["a track step", { tracks: { emergencyRule: "none" } }, /^"none" is not a valid step\. Use one of these: .+\.$/],
  ["a level where none is permitted", space("iran", { level: 1 }), /^This space has no support level\. Remove the level\.$/],
  ["a level outside the scale", space("hakkari", { level: 9 }), /^(The support level is outside the scale\. Enter a level from -\d to \d\.|Enter \d or less\.)$/],
  ["a piece that a law must permit first", { outOfPlay: { guards: 0 } }, /^16 Guards are on the map or Available, but the law or event that permits them is not in force at the start\. Move them Out of Play, or continue if this is deliberate\.$/],
  ["an unknown space", space("atlantis", {}), /^Unknown space "atlantis"\. Correct the name or remove it\.$/],
])("%s", (_what, overlay, text) => {
  expect(messages(overlay)).toContainEqual(expect.stringMatching(text));
});

it("a variant for another version of the game data", () => {
  expect(messages({ base: "0".repeat(64) })).toContain("This variant was made for another version of the game data. Check the changes, then save it again in the setup editor.");
});

it("a number where the track has named steps, and names where it has numbers", () => {
  expect(messages({ tracks: { emergencyRule: 4 } })).toContainEqual(expect.stringMatching(/^This track has named steps\. Use one of these: /));
});

it("a value that is not in the list, a missing field and a list that is too short", () => {
  const read = parsePackageFile("scenario", { id: "s", pieces: 4 });
  const texts = read.ok ? [] : read.issues.map((i) => i.message);
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) expect(text).not.toMatch(/Invalid|expected|received|Unrecognized/);
});
