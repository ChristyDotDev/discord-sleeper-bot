import { afterEach, expect, test, vi } from "vitest";
import { sleeper, teamNames } from "../src/sleeper.js";
import { roster } from "./helpers.js";

afterEach(() => vi.unstubAllGlobals());
const respond = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

test("an unknown league is null, whether Sleeper says 404 or null", async () => {
  respond("null", 404);
  expect(await sleeper.league("1")).toBeNull();
  respond("null");
  expect(await sleeper.league("1")).toBeNull();
});

test("outages and empty rosters are errors", async () => {
  respond("oops", 503);
  await expect(sleeper.league("1")).rejects.toThrow("Sleeper returned 503");
  respond("[]");
  await expect(sleeper.rosters("1")).rejects.toThrow();
});

test("loads players once, then uses the cache", async () => {
  const fetchMock = vi.fn(async () => Response.json({ "1": { full_name: "A B", fantasy_positions: ["RB"], team: "KC", injury_status: "Out" }, PHI: { first_name: "Philadelphia", last_name: "Eagles" } }));
  vi.stubGlobal("fetch", fetchMock);
  const expected = {
    "1": { name: "A B", positions: ["RB"], team: "KC", injury: "Out" },
    PHI: { name: "Philadelphia Eagles", positions: [], team: null, injury: null },
  };
  expect(await sleeper.players()).toEqual(expected);
  expect(await sleeper.players()).toEqual(expected);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("ownerless teams get a number", () => {
  const names = teamNames([{ ...roster(1, 0), owner_id: "u" }, roster(2, 0)], [{ user_id: "u", display_name: "Sam" }]);
  expect([...names.values()]).toEqual(["Sam", "Team 2"]);
});
