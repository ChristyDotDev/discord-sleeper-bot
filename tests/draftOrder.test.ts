import { describe, expect, test } from "vitest";
import { firstRoundOwners, isAuction, rankSlots } from "../src/draftOrder.js";
import { league, roster, season } from "./helpers.js";

const slotOrder = (...args: Parameters<typeof rankSlots>) => rankSlots(...args).map((slot) => slot.rosterId);

describe("reference league", () => {
  test.each([
    ["2023", "2024"],
    ["2024", "2025"],
    ["2025", "2026"],
  ])("%s results reproduce the real %s draft order", (year, next) => {
    const { league, rosters, bracket } = season(year);
    const target = season(next);
    const rosterOf = new Map(target.rosters.map((r) => [r.owner_id, r.roster_id]));
    const actual = Object.entries(target.drafts[0]!.draft_order)
      .sort(([, a], [, b]) => a - b)
      .map(([user]) => rosterOf.get(user));
    expect(actual).toHaveLength(10);
    expect(slotOrder(league, rosters, bracket)).toEqual(actual);
    expect(rankSlots(league, rosters, bracket).every((slot) => slot.locked)).toBe(true);
  });
});

describe("slotOrder", () => {
  const midSeason = league({
    status: "in_season",
    settings: { playoff_teams: 2, playoff_week_start: 15, last_scored_leg: 10 },
  });

  test("uses the standings, not the bracket, before the playoffs", () => {
    const rosters = [roster(1, 900, 9), roster(2, 800, 8), roster(3, 1000, 1), roster(4, 950, 2)];
    expect(slotOrder(midSeason, rosters, [{ r: 1, t1: 3, t2: 4 }])).toEqual([4, 3, 2, 1]);
  });

  test("keeps surviving playoff teams last while the bracket is unfinished", () => {
    const rosters = [roster(1, 500), roster(2, 600), roster(3, 900), roster(4, 100), roster(5, 999)];
    const bracket = [
      { r: 1, t1: 1, t2: 3, w: 1, l: 3 },
      { r: 1, t1: 2, t2: 4, w: null, l: null },
      { r: 2, p: 1, t1: 1, t2: null },
    ];
    const playoffs = league({ status: "in_season", settings: { playoff_teams: 4, playoff_week_start: 15, last_scored_leg: 15 } });
    expect(slotOrder(playoffs, rosters, bracket)).toEqual([5, 3, 4, 1, 2]);
  });

  test("ignores losses in placement games", () => {
    const rosters = [roster(1, 400), roster(2, 300), roster(3, 200), roster(4, 100)];
    const bracket = [
      { r: 1, t1: 1, t2: 4, w: 1, l: 4 },
      { r: 1, t1: 2, t2: 3, w: 2, l: 3 },
      { r: 2, p: 1, t1: 1, t2: 2, w: 2, l: 1 },
      { r: 2, p: 3, t1: 3, t2: 4, w: 3, l: 4 },
    ];
    expect(slotOrder(league(), rosters, bracket)).toEqual([4, 3, 1, 2]);
  });

  test("breaks Max PF ties by points for, then roster number", () => {
    const rosters = [roster(3, 500, 0, 90), roster(2, 500, 0, 80), roster(1, 500, 0, 90)];
    expect(slotOrder(league({ settings: { playoff_teams: 0 } }), rosters, [])).toEqual([2, 1, 3]);
  });

  test("gives division winners a playoff place", () => {
    const inDivision = (r: ReturnType<typeof roster>, division: number) => ({ ...r, settings: { ...r.settings, division } });
    const rosters = [inDivision(roster(1, 900, 9), 1), inDivision(roster(2, 800, 8), 1), inDivision(roster(3, 700, 3), 2)];
    const divided = { ...midSeason, settings: { ...midSeason.settings, divisions: 2 } };
    expect(slotOrder(divided, rosters, [])).toEqual([2, 3, 1]);
  });
});

test("gaps compare neighbours, and restart at each stage", () => {
  const bracket = [{ r: 1, p: 1, t1: 3, t2: 4, w: 4, l: 3 }];
  const slots = rankSlots(league(), [roster(1, 500), roster(2, 620), roster(3, 900), roster(4, 800)], bracket);
  expect(slots.map(({ rosterId, gap }) => [rosterId, gap])).toEqual([[1, null], [2, 120], [3, null], [4, null]]);
});

describe("locks", () => {
  const rosters = [roster(1, 100), roster(2, 200), roster(3, 300), roster(4, 400), roster(5, 500), roster(6, 600)];
  const locked = (status: string, lastScored: number, bracket: Parameters<typeof rankSlots>[2]) =>
    rankSlots(league({ status, settings: { playoff_teams: 4, playoff_week_start: 15, last_scored_leg: lastScored } }), rosters, bracket)
      .filter((slot) => slot.locked)
      .map((slot) => slot.rosterId);
  const seeded = [
    { r: 1, t1: 3, t2: 6, w: null, l: null },
    { r: 1, t1: 4, t2: 5, w: null, l: null },
    { r: 2, p: 1, t1: null, t2: null, w: null, l: null },
    { r: 2, p: 3, t1: null, t2: null, w: null, l: null },
  ];

  test("nothing is locked while Max PF can still change", () => {
    expect(locked("in_season", 13, seeded)).toEqual([]);
  });

  test("teams out of the playoffs lock when the regular season ends", () => {
    expect(locked("post_season", 14, seeded)).toEqual([1, 2]);
  });

  test("a round's losers lock once every game in it is decided", () => {
    const half = [{ ...seeded[0]!, w: 6, l: 3 }, ...seeded.slice(1)];
    expect(locked("post_season", 15, half)).toEqual([1, 2]);
    const round = [{ ...seeded[0]!, w: 6, l: 3 }, { ...seeded[1]!, w: 4, l: 5 }, ...seeded.slice(2)];
    expect(locked("post_season", 15, round)).toEqual([1, 2, 3, 5]);
  });

  test("placement games don't hold back the finalists", () => {
    const done = [
      { ...seeded[0]!, w: 6, l: 3 },
      { ...seeded[1]!, w: 4, l: 5 },
      { ...seeded[2]!, t1: 6, t2: 4, w: 6, l: 4 },
      seeded[3]!,
    ];
    expect(locked("post_season", 16, done)).toEqual([1, 2, 3, 5, 4, 6]);
  });
});

test("spots an auction from the next draft, or else the latest", () => {
  const draft = (year: string, type: string) => ({ season: year, status: "complete", type });
  expect(isAuction([draft("2025", "linear"), draft("2026", "auction")], "2027")).toBe(true);
  expect(isAuction([draft("2026", "auction"), draft("2027", "linear")], "2027")).toBe(false);
  expect(isAuction([], "2027")).toBe(false);
});

test("applies trades for the right season and round only", () => {
  const traded = [
    { season: "2027", round: 1, roster_id: 1, owner_id: 2 },
    { season: "2028", round: 1, roster_id: 3, owner_id: 2 },
    { season: "2027", round: 2, roster_id: 4, owner_id: 2 },
  ];
  expect([...firstRoundOwners(traded, "2027")]).toEqual([[1, 2]]);
});
