// Package file schemas (04 s3 to s4) and their JSON Schema form for editor hints (DEC-05).
import { z } from "zod";
import { assumptionsSchema } from "./assumptions.ts";
import { rulesSchema } from "./rules.ts";
import { cardsSchema } from "./cards.ts";
import { factionsSchema } from "./factions.ts";
import { manifestSchema } from "./manifest.ts";
import { mapSchema } from "./map.ts";
import { markersSchema } from "./markers.ts";
import { parametersSchema } from "./parameters.ts";
import { piecesSchema } from "./pieces.ts";
import { scenarioSchema } from "./scenario.ts";
import { sequenceSchema } from "./sequence.ts";
import { tracksSchema } from "./tracks.ts";
import { variantSchema } from "./variant.ts";
import { victorySchema } from "./victory.ts";

/** One schema per package file. `scenario` applies to each file in `scenarios/`, `cards` to each in `cards/`, `variant` to each in `variants/`. */
export const packageFileSchemas = {
  manifest: manifestSchema,
  parameters: parametersSchema,
  factions: factionsSchema,
  pieces: piecesSchema,
  map: mapSchema,
  tracks: tracksSchema,
  markers: markersSchema,
  victory: victorySchema,
  sequence: sequenceSchema,
  scenario: scenarioSchema,
  assumptions: assumptionsSchema,
  rules: rulesSchema,
  /** Applies to each file in `cards/`. */
  cards: cardsSchema,
  /** Applies to each file in `variants/` (audit Plan 4 V1). */
  variant: variantSchema,
} as const;

export type PackageFile = keyof typeof packageFileSchemas;
export type PackageFileData<F extends PackageFile> = z.output<(typeof packageFileSchemas)[F]>;

export interface SchemaIssue {
  /** Dot path inside the file, for example `spaces.3.pop`. Empty for the file root. */
  readonly path: string;
  readonly message: string;
}

export type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly SchemaIssue[] };

/** A schema issue in plain words. `custom` issues have their own text in the schema. */
function plainIssue(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case "unrecognized_keys":
      return issue.keys.length === 1 ? `"${issue.keys[0] ?? ""}" is not a field here. Correct the name or remove it.` : `These fields do not belong here: ${issue.keys.map((k) => `"${k}"`).join(", ")}. Correct the names or remove them.`;
    case "invalid_type":
      return `The value is missing or has the wrong type. Enter ${TYPE_WORDS[issue.expected] ?? "a different value"}.`;
    case "too_small":
      return issue.origin === "number" || issue.origin === "int" ? `Enter ${String(issue.minimum)} or more.` : `Enter at least ${String(issue.minimum)}.`;
    case "too_big":
      return issue.origin === "number" || issue.origin === "int" ? `Enter ${String(issue.maximum)} or less.` : `Enter at most ${String(issue.maximum)}.`;
    case "invalid_value":
      return `Enter one of these: ${issue.values.map(String).join(", ")}.`;
    case "custom":
      return issue.message;
    default:
      return "The value has the wrong form. Compare it with a valid file.";
  }
}
const TYPE_WORDS: Readonly<Record<string, string>> = { int: "a whole number", number: "a number", string: "text", boolean: "true or false", array: "a list", object: "a group of fields", record: "a group of fields" };

/** V-SCHEMA: check parsed YAML data against the schema of its file. */
export function parsePackageFile<F extends PackageFile>(file: F, data: unknown): ParseResult<PackageFileData<F>> {
  const result = packageFileSchemas[file].safeParse(data);
  if (result.success) return { ok: true, value: result.data as PackageFileData<F> };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({ path: issue.path.map(String).join("."), message: plainIssue(issue) })),
  };
}

/** JSON Schema text per file name, for `game-packages/_schema/`. */
export function jsonSchemaFiles(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(packageFileSchemas).map(([file, schema]) => [
      `${file}.schema.json`,
      `${JSON.stringify(z.toJSONSchema(schema, { io: "input" }), null, 2)}\n`,
    ]),
  );
}
