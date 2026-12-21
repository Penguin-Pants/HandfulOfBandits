// Audit Plan 2 S1: a bot takes one seat of a play session. Full campaigns through the session
// service with each seat a bot and the other a scripted "human" that picks generated candidates.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { decisionPoint, generateCandidates, type DecisionKind } from "../src/cli/candidates.ts";
import { SearchRng } from "../src/cli/player-observation.ts";
import type { AnyCommand, FactionId, GameState, JsonObject, Ruleset } from "../src/engine/core/types.ts";
import { seatBots } from "../src/main.ts";
import { joinStatePart, seatStep } from "../src/cli/seat.ts";
import { buildApp } from "../src/server/app.ts";
import type { BotReview } from "../src/server/bot-review.ts";
import { ServiceError, SessionService } from "../src/server/service.ts";
import { openStore } from "../src/store/migrate.ts";
import { engine } from "./board.ts";
import { kurdishDir } from "./kurdish-package.ts";

const dir = mkdtempSync(join(tmpdir(), "hob-seat-"));
const db = openStore(join(dir, "store.sqlite"));
const service = new SessionService(db, join(kurdishDir, "..", ".."), seatBots);
const app = buildApp(service);
afterAll(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const start = (seats: Record<string, unknown>, seed = 5) => service.createSession({ dir: kurdishDir, scenarioId: "full-campaign", seed, name: "seat", seats });

/** The "human": the n-th generated candidate of its decision, with a fixed RNG. */
function human(ruleset: Ruleset, state: GameState, kind: DecisionKind, faction: FactionId, rng: SearchRng, extra: JsonObject = {}): AnyCommand {
  const options = generateCandidates(engine, ruleset, state, kind, faction, { familyCap: 14, broad: false, ...extra }).candidates;
  const pick = options[rng.int(options.length)];
  if (pick === undefined) throw new Error(`no ${kind} candidate for ${faction}`);
  return pick.command;
}

interface Played { readonly sessionId: string; readonly botActions: number; readonly partials: number; readonly kinds: Set<string> }

/** Play a full campaign: the bot acts when the service says so; the human and automatic steps otherwise. */
function play(seats: Record<string, string>, seed: number): Played {
  const created = start(seats, seed);
  const { sessionId } = created;
  const rng = new SearchRng(seed);
  let head = created.head;
  let botActions = 0;
  let partials = 0;
  const kinds = new Set<string>();
  for (let i = 0; i < 3000 && head.state.ended === null; i++) {
    const { ruleset } = service.session(sessionId);
    const point = decisionPoint(engine, ruleset, head.state);
    if (point.kind !== "auto" && point.kind !== "none") kinds.add(point.kind);
    const bot = service.botToAct(sessionId);
    if (bot !== null) {
      const step = service.botStep(sessionId, head.actionId, head.stateHash, null);
      if (step.actionId === null) {
        // A bot State part of a joint choice: the human PKK extends it.
        partials++;
        const kind = point.kind === "redeployState" ? "redeployPkk" : "legalPoliticsPkk";
        const extra = point.kind === "redeployState" ? { stateRedeploy: { troops: step.partial?.["troops"] ?? [], police: step.partial?.["police"] ?? [] } } : { stateLegalPolitics: step.partial ?? {} };
        head = service.submit(sessionId, human(ruleset, head.state, kind, "pkk", rng, extra), head.actionId, head.stateHash).head;
      } else {
        botActions++;
        head = service.session(sessionId).head;
      }
      continue;
    }
    if (point.kind === "none") throw new Error(`stall: ${point.reason}`);
    if (point.kind === "auto") {
      head = service.submit(sessionId, point.command, head.actionId, head.stateHash).head;
      continue;
    }
    if ((point.kind === "redeployState" || point.kind === "legalPoliticsState") && seats["pkk"] !== undefined) {
      // A human State part of a joint choice: the PKK bot extends it.
      const own = human(ruleset, head.state, point.kind, "state", rng);
      const step = service.botStep(sessionId, head.actionId, head.stateHash, (own["choice"] ?? {}) as JsonObject);
      expect(step.actionId).not.toBeNull();
      partials++;
      head = service.session(sessionId).head;
      continue;
    }
    head = service.submit(sessionId, human(ruleset, head.state, point.kind, point.faction, rng, point.kind === "legalPoliticsPkk" ? { stateLegalPolitics: {} } : {}), head.actionId, head.stateHash).head;
  }
  expect(head.state.ended).not.toBeNull();
  return { sessionId, botActions, partials, kinds };
}

describe("bot seat: session set-up", () => {
  it("lists the qualified roster for the Home screen", () => {
    const ids = service.seatPlayers().map((p) => p.id);
    expect(ids).toContain("S-ADAPT@4");
    expect(ids).toContain("P-SURV@4");
    expect(service.seatPlayers().filter((p) => p.recommended === true).map((p) => p.id)).toEqual(["S-CON@4"]);
  });

  it.each([
    [{ state: "S-NOPE@1" }, "Unknown player"],
    [{ state: "P-SURV@4" }, "plays pkk, not state"],
    [{ state: "S-CTRL-concentration@1" }, "cannot take a seat"],
    [{ europe: "S-ADAPT@4" }, "Unknown seat faction"],
  ])("refuses seats %j", (seats, message) => {
    expect(() => start(seats)).toThrow(expect.objectContaining({ status: 400, message: "The selected bot cannot play that side. Select another player for the side.", detail: expect.stringContaining(message) as unknown }));
  });

  it("refuses a seat when the server has no bots", () => {
    const plain = new SessionService(db, join(kurdishDir, "..", ".."));
    expect(() => plain.createSession({ dir: kurdishDir, scenarioId: "full-campaign", seed: 1, name: "x", seats: { state: "S-ADAPT@4" } })).toThrow("no bot players");
  });

  it("refuses a bot step when a human acts, and a stale head", () => {
    const { sessionId, head } = start({ state: "S-RANDOM@1" });
    // Setup: an automatic Advance, no player decision.
    expect(service.botToAct(sessionId)).toBeNull();
    expect(() => service.botStep(sessionId, head.actionId, head.stateHash, null)).toThrow(ServiceError);
    const moved = service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash);
    expect(() => service.botStep(sessionId, head.actionId, head.stateHash, null)).toThrow("changed in another tab");
    expect(moved.head.state.turn.phase).toBe("card");
  });

  it("lets the bot act in a resumed abandoned session, as a human may (PR 128 review)", () => {
    const { sessionId, head } = start({ pkk: "P-RANDOM@1" });
    const card = service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash).head;
    service.endSession(sessionId, null);
    expect(service.session(sessionId).session.status).toBe("abandoned");
    expect(service.botToAct(sessionId)).toBe("pkk");
    expect(service.botStep(sessionId, card.actionId, card.stateHash, null).actionId).not.toBeNull();
  });

  it("refuses a human command at the bot's decision", () => {
    const { sessionId, head } = start({ pkk: "P-RANDOM@1" });
    // The PKK is First Eligible on card 1 (sequence.yaml firstEligibleAtStart).
    const card = service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash).head;
    expect(service.botToAct(sessionId)).toBe("pkk");
    expect(() => service.submit(sessionId, { type: "Pass", faction: "pkk" }, card.actionId, card.stateHash)).toThrow("The PKK bot acts now. Wait for its action, then choose yours.");
  });
});

describe("bot seat: full campaigns", () => {
  it("a State bot plays every State decision; its records are in the History", () => {
    const run = play({ state: "S-RANDOM@1" }, 11);
    expect(run.botActions).toBeGreaterThan(20);
    expect(run.partials).toBeGreaterThan(0);
    const history = service.history(run.sessionId);
    const stateCards = history.filter((h) => h.action.faction === "state" && h.action.kind === "cardChoice");
    expect(stateCards.length).toBeGreaterThan(0);
    // Every State card choice came from the bot and says why.
    for (const h of stateCards) {
      const [record] = h.bot as { player: string; selected: string; candidates: number }[];
      expect(record?.player).toBe("S-RANDOM@1");
      expect(record?.candidates).toBeGreaterThan(0);
    }
    // The bot State part of a joint choice is recorded on the action the human PKK committed.
    expect(history.some((h) => (h.bot as { kind: string }[]).some((r) => r.kind === "redeployState"))).toBe(true);
    // Every PKK card choice is the human's: no bot record.
    expect(history.filter((h) => h.action.faction === "pkk" && h.action.kind === "cardChoice").every((h) => h.bot.length === 0)).toBe(true);
    // The stored commands replay to the same head (DEC-19).
    const { session, ruleset } = service.session(run.sessionId);
    expect(service.replayCheck(session, ruleset)).toBeNull();
  }, 240_000);

  // P-FLOW@2 copies the State part from the generated candidates (doc 49 s13).
  it.each(["P-RANDOM@1", "P-FLOW@2"])("a PKK bot (%s) extends the human State part of Redeploy and Legal Politics", (bot) => {
    const run = play({ pkk: bot }, 12);
    expect(run.partials).toBeGreaterThan(0);
    const history = service.history(run.sessionId);
    expect(history.some((h) => (h.bot as { kind: string }[]).some((r) => r.kind === "redeployPkk"))).toBe(true);
    expect(history.filter((h) => h.action.faction === "pkk" && h.action.kind === "cardChoice").every((h) => h.bot.length === 1)).toBe(true);
  }, 240_000);
});

describe("bot seat: HTTP", () => {
  it("returns review steps for the committed head and refuses a stale branch before a bot acts", async () => {
    const { sessionId, head } = start({ pkk: "P-RANDOM@1" });
    const card = service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash).head;
    const branchId = service.session(sessionId).session.current_branch_id;
    const url = `/api/sessions/${sessionId}/bot-step`;
    const payload = { headActionId: card.actionId, headStateHash: card.stateHash, reviewBranchId: branchId };
    const stale = await app.inject({ method: "POST", url, payload: { ...payload, reviewBranchId: "old-branch" } });
    expect(stale.statusCode).toBe(409);
    expect(service.session(sessionId).head.stateHash).toBe(card.stateHash);
    const response = await app.inject({ method: "POST", url, payload });
    expect(response.statusCode).toBe(200);
    const committed = service.session(sessionId).head;
    const body = response.json<{ actionId: string; review: BotReview }>();
    expect(body).toMatchObject({ actionId: committed.actionId, review: { branchId, stateHash: committed.stateHash } });
    expect(body.review.steps?.[0]?.faction).toBe("pkk");
    expect(committed.stateHash).not.toBe(card.stateHash);
  });

  it("creates a seated session, reports the bot to act and steps it", async () => {
    const created = await app.inject({ method: "POST", url: "/api/sessions", payload: { dir: kurdishDir, scenarioId: "full-campaign", seed: 3, name: "http", seats: { state: "S-RANDOM@1" } } });
    expect(created.statusCode).toBe(201);
    const { sessionId, head } = created.json<{ sessionId: string; head: { actionId: string; stateHash: string } }>();
    await app.inject({ method: "POST", url: `/api/sessions/${sessionId}/commands`, payload: { command: { type: "Advance" }, headActionId: head.actionId } });
    const now = (await app.inject({ method: "GET", url: `/api/sessions/${sessionId}` })).json<{ botToAct: string | null; head: { actionId: string; stateHash: string; state: GameState } }>();
    const first = now.head.state.initiative.firstEligible;
    expect(now.botToAct).toBe(first === "state" ? "state" : null);
    const bad = await app.inject({ method: "POST", url: `/api/sessions/${sessionId}/bot-step`, payload: { headActionId: now.head.actionId, partial: [1] } });
    expect(bad.statusCode).toBe(400);
    const seats = await app.inject({ method: "GET", url: "/api/seat-players" });
    expect(seats.json<{ id: string }[]>().length).toBeGreaterThan(0);
    if (first === "state") {
      const step = await app.inject({ method: "POST", url: `/api/sessions/${sessionId}/bot-step`, payload: { headActionId: now.head.actionId, headStateHash: now.head.stateHash } });
      expect(step.statusCode).toBe(200);
      expect(step.json<{ actionId: string | null }>().actionId).not.toBeNull();
    }
    const refused = await app.inject({ method: "POST", url: "/api/sessions", payload: { dir: kurdishDir, scenarioId: "full-campaign", seed: 3, name: "x", seats: "state" } });
    expect(refused.statusCode).toBe(400);
  });
});

describe("bot seat: decision review (audit Plan 2 S4)", () => {
  it("a v4 card decision records the top candidates with their commands, values and the sampled line", () => {
    const { sessionId, head } = start({ pkk: "P-SURV@4" });
    service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash);
    const now = service.session(sessionId).head;
    const step = service.botStep(sessionId, now.actionId, now.stateHash, null);
    const [record] = step.records as { selected: string; review: { id: string; value: number | null; command: { type: string } }[]; line?: { faction: string; command: { type: string } }[] }[];
    expect(record?.review.length).toBeGreaterThanOrEqual(2);
    expect(record?.review.length).toBeLessThanOrEqual(4);
    expect(record?.review[0]?.id).toBe(record?.selected);
    expect(record?.review.every((c) => typeof c.command.type === "string" && c.value !== null)).toBe(true);
    expect(record?.line?.length ?? 0).toBeGreaterThan(0);
    expect(record?.line?.some((p) => p.faction === "state")).toBe(true);
    // The History shows the same record for the committed action.
    const last = service.history(sessionId).at(-1);
    expect(last?.bot).toEqual(step.records);
  }, 120_000);
});

describe("bot seat: joint phases (PR 128 review)", () => {
  /** Drive a State-bot session until the bot shows a State part of `phase` to the human PKK. */
  function toPartial(phase: string, seed: number): { sessionId: string; head: ReturnType<typeof service.session>["head"]; partial: JsonObject; options: readonly JsonObject[] | null } {
    const created = start({ state: "S-RANDOM@1" }, seed);
    const { sessionId } = created;
    const rng = new SearchRng(seed);
    let head = created.head;
    for (let i = 0; i < 3000 && head.state.ended === null; i++) {
      const { ruleset } = service.session(sessionId);
      const point = decisionPoint(engine, ruleset, head.state);
      if (service.botToAct(sessionId) !== null) {
        const step = service.botStep(sessionId, head.actionId, head.stateHash, null);
        const now = service.session(sessionId).head;
        if (step.actionId === null && ruleset.sequence.propagandaPhases[now.state.turn.step] === phase) return { sessionId, head: now, partial: step.partial ?? {}, options: step.options };
        if (step.actionId === null) head = service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash).head;
        else head = now;
        continue;
      }
      if (point.kind === "none") throw new Error(point.reason);
      const command = point.kind === "auto" ? point.command : human(ruleset, head.state, point.kind, point.faction, rng, point.kind === "legalPoliticsPkk" ? { stateLegalPolitics: {} } : {});
      head = service.submit(sessionId, command, head.actionId, head.stateHash).head;
    }
    throw new Error(`no ${phase} partial`);
  }

  it("keeps the bot State part of Redeploy when the human PKK sends Advance, and refuses another command", () => {
    const { sessionId, head, partial } = toPartial("redeploy", 21);
    expect(() => service.submit(sessionId, { type: "Pass", faction: "pkk" }, head.actionId, head.stateHash)).toThrow("Add only the PKK part");
    const branchId = service.session(sessionId).session.current_branch_id;
    const done = service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash, branchId);
    expect(done.review).toMatchObject({ branchId, stateHash: done.head.stateHash, steps: [{ name: "redeploy", faction: "state" }] });
    const committed = JSON.parse((db.prepare("SELECT payload FROM commands WHERE action_id = ?").get(done.actionId) as { payload: string }).payload) as { type: string; choice: JsonObject };
    expect(committed.type).toBe("PropagandaChoice");
    expect(committed.choice["troops"]).toEqual(partial["troops"] ?? []);
    expect(committed.choice["police"]).toEqual(partial["police"] ?? []);
    expect(committed.choice["guerrilla"]).toEqual([]);
    const records = service.history(sessionId).find((h) => h.action.action_id === done.actionId)?.bot as { humanJoined?: boolean }[];
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((r) => r.humanJoined === true)).toBe(true);
  }, 240_000);

  it("always lets the human PKK route its own Redeploy after a State bot part", () => {
    const { ruleset } = service.session(start({}).sessionId);
    const s = engine.start(ruleset, "full-campaign", 1).state;
    const redeploy = { ...s, turn: { ...s.turn, phase: "propaganda", step: ruleset.sequence.propagandaPhases.indexOf("redeploy") } };
    const step = seatStep(engine, ruleset, redeploy, { state: "S-RANDOM@1" }, null);
    expect(step.command).toBeNull();
    expect(step.partial).not.toBeNull();
    expect(step.options).toBeNull();
  });

  it("joins only the PKK answers from the human command", () => {
    expect(joinStatePart("legalPolitics", { closureFiling: true, ceasefire: { accept: true } }, { type: "PropagandaChoice", phase: "legalPolitics", choice: { closureFiling: false, ceasefire: { accept: false, leave: { pkk: true, state: true } } } }))
      .toEqual({ type: "PropagandaChoice", phase: "legalPolitics", choice: { closureFiling: true, ceasefire: { accept: true, leave: { pkk: true } } } });
    expect(joinStatePart("legalPolitics", {}, { type: "Advance" })).toEqual({ type: "Advance" });
    expect(joinStatePart("legalPolitics", {}, { type: "PropagandaChoice", phase: "legalPolitics", choice: { ceasefire: { pkkEnd: true } } })).toEqual({ type: "PropagandaChoice", phase: "legalPolitics", choice: { ceasefire: { pkkEnd: true } } });
    expect(joinStatePart("redeploy", { troops: [{ from: "a", to: "b", count: 1 }], police: [] }, { type: "PropagandaChoice", phase: "redeploy", choice: { troops: [{ from: "x", to: "y", count: 9 }], guerrilla: [{ from: "c", to: "d", count: 2 }] } }))
      .toEqual({ type: "PropagandaChoice", phase: "redeploy", choice: { troops: [{ from: "a", to: "b", count: 1 }], police: [], guerrilla: [{ from: "c", to: "d", count: 2 }] } });
    expect(() => joinStatePart("redeploy", {}, { type: "PropagandaChoice", phase: "legalPolitics", choice: {} })).toThrow(RangeError);
  });

  it("sends a human State part to the PKK bot only when that decision is open", () => {
    const created = start({ pkk: "P-RANDOM@1" }, 31);
    const { sessionId } = created;
    const rng = new SearchRng(31);
    let head = created.head;
    let joint = 0;
    let autoLegal = 0;
    for (let i = 0; i < 3000 && head.state.ended === null; i++) {
      const { ruleset } = service.session(sessionId);
      const point = decisionPoint(engine, ruleset, head.state);
      const phase = ruleset.sequence.propagandaPhases[head.state.turn.step];
      if (head.state.turn.phase === "propaganda" && phase === "legalPolitics" && point.kind === "auto") {
        autoLegal++;
        expect(service.botExtends(sessionId)).toBe(false);
      }
      if (service.botToAct(sessionId) !== null) {
        service.botStep(sessionId, head.actionId, head.stateHash, null);
        head = service.session(sessionId).head;
        continue;
      }
      if (point.kind === "redeployState" || point.kind === "legalPoliticsState") {
        expect(service.botExtends(sessionId)).toBe(true);
        // A human State command sent straight to submit would skip the PKK bot.
        expect(() => service.submit(sessionId, { type: "Advance" }, head.actionId, head.stateHash)).toThrow("The PKK bot must add its part");
        joint++;
        const own = human(ruleset, head.state, point.kind, "state", rng);
        service.botStep(sessionId, head.actionId, head.stateHash, (own["choice"] ?? {}) as JsonObject);
        head = service.session(sessionId).head;
        continue;
      }
      if (point.kind === "none") throw new Error(point.reason);
      const command = point.kind === "auto" ? point.command : human(ruleset, head.state, point.kind, point.faction, rng);
      head = service.submit(sessionId, command, head.actionId, head.stateHash).head;
    }
    expect(joint).toBeGreaterThan(0);
    expect(autoLegal).toBeGreaterThan(0);
  }, 240_000);
});
