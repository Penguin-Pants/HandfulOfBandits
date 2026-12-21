// Texts that the server sends to a screen: plain words, a way forward, and the raw cause only in `detail`.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { AnyCommand } from "../src/engine/core/types.ts";
import { seatBots } from "../src/main.ts";
import { buildApp } from "../src/server/app.ts";
import { SessionService } from "../src/server/service.ts";
import { promptText } from "../src/server/text.ts";
import { pack } from "../src/store/common.ts";
import { openStore } from "../src/store/migrate.ts";
import { kurdishDir } from "./kurdish-package.ts";
import { refusalFaults } from "./refusals.ts";

const db = openStore(":memory:");
const service = new SessionService(db, "");
const app = buildApp(service);
afterAll(async () => { await app.close(); db.close(); });

const created = service.createSession({ dir: kurdishDir, scenarioId: "full-campaign", seed: 7, name: "Messages" });
const id = created.sessionId;
const card = service.submit(id, { type: "Advance" }, created.head.actionId, created.head.stateHash).head;
const post = async (url: string, payload?: unknown) => {
  const res = await app.inject({ method: "POST", url, ...(payload === undefined ? {} : { payload: payload as object }) });
  return { status: res.statusCode, ...res.json<{ error: string; detail: unknown }>() };
};

describe("malformed requests", () => {
  it.each([
    ["/api/packages/validate", {}],
    ["/api/variants/check", { dir: "x", name: 1 }],
    ["/api/variants", { dir: "x" }],
    ["/api/sessions", { dir: "x", scenarioId: "y", seed: "7" }],
    ["/api/sessions", { dir: "x", scenarioId: "y", seed: 7, seats: [] }],
    [`/api/sessions/${id}/validate`, {}],
    [`/api/sessions/${id}/commands`, { command: { type: "Pass" } }],
    [`/api/sessions/${id}/bot-step`, { headActionId: "a", partial: [] }],
    [`/api/sessions/${id}/undo`, {}],
    [`/api/sessions/${id}/branches`, {}],
    ["/api/review/status", { annotationIds: [] }],
    [`/api/sessions/${id}/annotations`, { anchor: "nowhere", text: "x" }],
    [`/api/sessions/${id}/feedback`, {}],
  ])("%s says what to do and keeps the field name in detail", async (url, payload) => {
    const res = await post(url, payload);
    expect(res.status).toBe(400);
    expect(res.error).toBe("The app sent an incomplete request. Reload the page and try again. If the message returns, report it with a note.");
    expect(res.detail).toEqual(expect.any(String));
  });

  it("uses the same text for a body that is not JSON, and plain text for an unknown address", async () => {
    const broken = await app.inject({ method: "POST", url: "/api/sessions", headers: { "content-type": "application/json" }, payload: "{" });
    expect([broken.statusCode, broken.json<{ error: string }>().error]).toEqual([400, expect.stringMatching(/^The app sent an incomplete request/)]);
    const nowhere = await app.inject({ url: "/api/nothing" });
    expect([nowhere.statusCode, nowhere.json<{ error: string }>().error]).toEqual([404, expect.stringMatching(/^The server does not have this function/)]);
  });
});

it("hides the raw text of an unexpected error and writes it to the console", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const list = vi.spyOn(service, "listSessions").mockImplementation(() => { throw new Error("SQLITE_CORRUPT: database disk image is malformed"); });
  try {
    const res = await app.inject({ url: "/api/sessions" });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: expect.stringMatching(/^The server had an unexpected problem\. Reload the page/) as string, detail: "SQLITE_CORRUPT: database disk image is malformed" });
    expect(log).toHaveBeenCalledOnce();
  } finally { list.mockRestore(); log.mockRestore(); }
});

describe("refused actions", () => {
  it("sends the engine's refusals as the error text", async () => {
    const command: AnyCommand = { type: "Pass", faction: "state" };
    const [first] = service.validateCommand(id, command).violations;
    const res = await post(`/api/sessions/${id}/commands`, { command, headActionId: card.actionId, headStateHash: card.stateHash });
    expect(res.status).toBe(422);
    expect(res.error).toBe(first?.message);
    expect(res.error).toMatch(/Rule 2\.3 /);
  });

  it("gives each closed box and each greyed Operation a cited reason", () => {
    // The PKK is First Eligible: it takes Op Only, then the State sees the closed boxes.
    const legal = service.legalChoices(id) as unknown as Legal;
    expect(legal.boxes.every((b) => b.allowed && b.reason === null)).toBe(true);
    const greyed = legal.actions.filter((a) => !a.ok);
    const at = legal.actions.find((a) => a.id === "pkk.rally")?.locations[0] ?? "";
    const plan = { op: "pkk.rally", locations: [at], perLocation: { [at]: { option: "place" } }, sa: null, subActions: [] };
    service.submit(id, { type: "ChooseOperation", faction: "pkk", box: "opOnly", plan }, card.actionId, card.stateHash);
    const next = service.legalChoices(id) as unknown as Legal;
    const closed = next.boxes.filter((b) => !b.allowed);
    expect(closed.length).toBeGreaterThan(0);
    for (const b of closed) expect(refusalFaults({ code: "box", message: b.reason ?? "", ruleRef: null, location: null })).toEqual([]);
    for (const a of [...greyed, ...next.actions.filter((x) => !x.ok)]) expect(refusalFaults({ code: a.id, message: a.reason ?? "", ruleRef: null, location: null })).toEqual([]);
    expect([...greyed, ...next.actions.filter((x) => !x.ok)].length).toBeGreaterThan(0);
  });
});

describe("states that the other tests do not provoke", () => {
  const start = { dir: kurdishDir, scenarioId: "full-campaign", seed: 7 };
  it.each([
    ["an unknown scenario", 404, "/api/sessions", { ...start, scenarioId: "none" }, /^This scenario is not in the game data\. Select another scenario\.$/],
    ["a seed below 0", 400, "/api/sessions", { ...start, seed: -1 }, /^The seed must be a whole number of 0 or more\. Enter another seed\.$/],
    ["a package folder with no package", 422, "/api/sessions", { ...start, dir: "no-such-folder" }, /^The game data has errors, so the app cannot use it\. Open the package check/],
  ])("%s", async (_what, status, url, payload, text) => {
    const res = await post(url, payload);
    expect([res.status, res.error]).toEqual([status, expect.stringMatching(text)]);
  });

  it("a variant with errors", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hob messages "));
    try {
      cpSync(kurdishDir, dir, { recursive: true });
      writeFileSync(join(dir, "variants", "broken.yaml"), `base: ${"0".repeat(64)}\nscenario: full-campaign\nspaces: {atlantis: {}}\n`);
      const res = await post("/api/sessions", { ...start, dir, variant: "broken" });
      expect([res.status, res.error]).toEqual([422, 'The variant "broken" has errors. Open it in the setup editor and correct them.']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("a bot step with no bot", async () => {
    const { head } = service.session(id);
    const res = await post(`/api/sessions/${id}/bot-step`, { headActionId: head.actionId, stateHash: head.stateHash });
    expect([res.status, res.error]).toEqual([409, "No bot plays in this game. Reload the page, then choose the action yourself."]);
  });

  it("a bot that fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const own = openStore(":memory:");
    const crash = (): never => { throw new TypeError("weights is undefined"); };
    const bots = { ...seatBots, step: crash };
    const botService = new SessionService(own, "", bots);
    const botApp = buildApp(botService);
    try {
      const first = botService.createSession({ ...start, name: "Bot", seats: { pkk: seatBots.players().find((p) => p.faction === "pkk")?.id } });
      const res = await botApp.inject({ method: "POST", url: `/api/sessions/${first.sessionId}/bot-step`, payload: { headActionId: first.head.actionId, stateHash: first.head.stateHash } });
      expect([res.statusCode, res.json()]).toEqual([500, { error: "The bot could not choose an action, and the game did not change. Select Retry. If the message returns, report it with a note.", detail: "weights is undefined" }]);
    } finally { await botApp.close(); own.close(); log.mockRestore(); }
  });

  it("an unknown position and a file that is too large", async () => {
    const view = await app.inject({ url: `/api/sessions/${id}/states/none/view` });
    expect([view.statusCode, view.json<{ error: string }>().error]).toEqual([404, "This game position is not saved. Reload the page and select another action."]);
    const large = await app.inject({ method: "POST", url: "/api/variants/check", headers: { "content-type": "application/json" }, payload: `{"text":"${"x".repeat(1_100_000)}"}` });
    expect([large.statusCode, large.json<{ error: string }>().error]).toEqual([413, "The text or file is too large. Use a smaller one, then try again."]);
  });

  it("a saved game with damaged data", async () => {
    const error = async (damage: string, url: string): Promise<[number, string]> => {
      const own = openStore(":memory:");
      const first = new SessionService(own, "").createSession({ ...start, name: "Damaged" });
      own.pragma("foreign_keys = OFF");
      own.exec(damage);
      const damaged = buildApp(new SessionService(own, ""));
      const res = await damaged.inject({ url: `/api/sessions/${first.sessionId}${url}` });
      await damaged.close();
      own.close();
      return [res.statusCode, res.json<{ error: string }>().error];
    };
    expect(await error("DELETE FROM package_versions", "")).toEqual([500, expect.stringMatching(/^The game data of this saved game is missing, so the game cannot open\. Return to Home/)]);
    expect(await error(`UPDATE package_versions SET content = X'${pack("{}").toString("hex")}'`, "")).toEqual([500, expect.stringMatching(/^This version of the app cannot read the game data of this saved game\. Return to Home/)]);
    expect(await error("UPDATE sessions SET head_action_id = NULL", "")).toEqual([500, expect.stringMatching(/^This saved game has no saved position, so it cannot open\. Return to Home/)]);
  });

  it("an app that is not built", async () => {
    const none = buildApp(service, join(tmpdir(), "hob-no-such-ui"));
    const page = await none.inject({ url: "/" });
    expect([page.statusCode, page.json<{ error: string }>().error]).toEqual([404, expect.stringMatching(/^The app pages are not built\. Run npm run build in the sim folder/)]);
    await none.close();
  });
});

it("shows a Decision prompt without its design reference", () => {
  expect(promptText("Host Pressure changed access. The roll and cost remain (DEC-54).")).toBe("Host Pressure changed access. The roll and cost remain.");
});

interface Legal {
  readonly boxes: readonly { readonly box: string; readonly allowed: boolean; readonly reason: string | null }[];
  readonly actions: readonly { readonly id: string; readonly ok: boolean; readonly locations: readonly string[]; readonly reason: string | null }[];
}
