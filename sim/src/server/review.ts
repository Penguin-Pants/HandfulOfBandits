// Feedback review (07 s7; P2-17, P3a-08): filters and the final substring match. The service
// uses FTS5 to narrow search candidates before applying these filters.
import type { Ruleset } from "../engine/core/types.ts";
import { cardTitle } from "./cause.ts";
import type { AnnotationRow } from "../store/repos/annotations.ts";

export interface ReviewRow {
  readonly annotationId: string;
  readonly sessionId: string;
  readonly sessionName: string;
  readonly createdAt: string;
  readonly anchor: string;
  readonly actionId: string | null;
  readonly stateHash: string | null;
  readonly categories: readonly string[];
  readonly text: string;
  readonly status: string;
  readonly faction: string | null;
  readonly cardId: string | null;
  readonly cardTitle: string | null;
  readonly version: string | null;
  readonly rulesetVersion: string | null;
  /** Selected space and the action's plan locations (T-ANN-06). */
  readonly spaces: readonly string[];
  /** Names of `spaces` and `categories`, in the same order. */
  readonly spaceNames: readonly string[];
  readonly categoryNames: readonly string[];
}

export interface ReviewFilter {
  readonly faction?: string;
  readonly card?: string;
  readonly space?: string;
  readonly category?: string;
  readonly version?: string;
  readonly rulesetVersion?: string;
  readonly session?: string;
  readonly anchor?: string;
  readonly status?: string;
  readonly q?: string;
}

function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

/** One review row from a stored note and its session name. */
export function reviewRow(note: AnnotationRow, sessionName: string, ruleset: Ruleset | null, categoryName: (id: string) => string): ReviewRow {
  const c = JSON.parse(note.context) as Record<string, unknown>;
  const plan = c["plan"] as { faction?: unknown; plan?: { locations?: unknown; sa?: { locations?: unknown } | null } } | undefined;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
  const locations = [...list(plan?.plan?.locations), ...list(plan?.plan?.sa?.locations)].filter((l): l is string => typeof l === "string");
  const selected = str(c["selected_space"]);
  const cardId = str(c["current_card_id"]);
  const spaces = [...new Set([...(selected === null ? [] : [selected]), ...locations])];
  const categories = JSON.parse(note.category_ids) as string[];
  return {
    annotationId: note.annotation_id,
    sessionId: note.session_id,
    sessionName,
    createdAt: note.created_at,
    anchor: note.anchor,
    actionId: note.action_id,
    stateHash: note.state_hash,
    categories,
    categoryNames: (categories.length === 0 ? ["general"] : categories).map(categoryName),
    text: note.text,
    status: note.status,
    faction: str(plan?.faction) ?? str(c["active_faction"]),
    cardId,
    cardTitle: ruleset === null ? null : cardTitle(ruleset, cardId),
    version: str(c["version"]),
    rulesetVersion: str(c["ruleset_version"]),
    spaces,
    spaceNames: spaces.map((id) => ruleset?.spaces.find((s) => s.id === id)?.name ?? id),
  };
}

/** Letters without case and accents, so "sirnak" finds "Şırnak". */
const plain = (s: string): string => s.toLowerCase().replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
/** A filter hits an exact ID or part of a shown name. */
const hit = (query: string | undefined, id: string | null, name: string | null): boolean => query === undefined || id === query || (name !== null && plain(name).includes(plain(query)));

export function filterRows(rows: readonly ReviewRow[], f: ReviewFilter): ReviewRow[] {
  const q = f.q?.toLowerCase();
  return rows.filter(
    (r) =>
      (f.faction === undefined || r.faction === f.faction) &&
      hit(f.card, r.cardId, r.cardTitle) &&
      (f.space === undefined || r.spaces.some((id, i) => hit(f.space, id, r.spaceNames[i] ?? null))) &&
      (f.category === undefined || r.categories.includes(f.category) || (f.category === "general" && r.categories.length === 0) || r.categoryNames.some((name) => hit(f.category, null, name))) &&
      (f.version === undefined || r.version === f.version) &&
      (f.rulesetVersion === undefined || r.rulesetVersion === f.rulesetVersion) &&
      hit(f.session, r.sessionId, r.sessionName) &&
      (f.anchor === undefined || r.anchor === f.anchor) &&
      (f.status === undefined || r.status === f.status) &&
      (q === undefined || r.text.toLowerCase().includes(q)),
  );
}
