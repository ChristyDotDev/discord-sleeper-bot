import { describe, expect, test } from "vitest";
import { buildPicks, draftFormat, rankSlots } from "../src/draftOrder.js";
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
  });

  test("uses the league's own draft settings", () => {
    const { league, drafts } = season("2026");
    expect(draftFormat(league, drafts, "2027")).toEqual({ type: "linear", rounds: 4, reversalRound: 0 });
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

describe("draftFormat", () => {
  const draft = (year: string, type: string, rounds: number, reversal_round = 0) => ({
    season: year, status: "complete", type, settings: { rounds, reversal_round },
  });

  test("prefers the next draft over the last one", () => {
    const drafts = [draft("2026", "linear", 2), draft("2027", "snake", 5, 3)];
    expect(draftFormat(league(), drafts, "2027")).toEqual({ type: "snake", rounds: 5, reversalRound: 3 });
  });

  test("does not copy a dynasty startup draft", () => {
    expect(draftFormat(league(), [draft("2026", "snake", 25)], "2027")).toEqual({ type: "linear", rounds: 2, reversalRound: 0 });
  });
});

describe("buildPicks", () => {
  const originals = (picks: ReturnType<typeof buildPicks>, round: number) =>
    picks.filter((pick) => pick.round === round).map((pick) => pick.originalId);

  test("linear repeats the order and snake flips it", () => {
    const linear = buildPicks([1, 2, 3], { type: "linear", rounds: 2, reversalRound: 0 }, [], "2027");
    expect(originals(linear, 2)).toEqual([1, 2, 3]);
    const snake = buildPicks([1, 2, 3], { type: "snake", rounds: 3, reversalRound: 0 }, [], "2027");
    expect([originals(snake, 2), originals(snake, 3)]).toEqual([[3, 2, 1], [1, 2, 3]]);
  });

  test("third round reversal", () => {
    const picks = buildPicks([1, 2], { type: "snake", rounds: 4, reversalRound: 3 }, [], "2027");
    expect([1, 2, 3, 4].map((round) => originals(picks, round))).toEqual([[1, 2], [2, 1], [2, 1], [1, 2]]);
  });

  test("applies trades for the right season and round only", () => {
    const traded = [
      { season: "2027", round: 1, roster_id: 1, owner_id: 2 },
      { season: "2028", round: 2, roster_id: 1, owner_id: 2 },
      { season: "2027", round: 2, roster_id: 2, owner_id: 2 },
    ];
    const picks = buildPicks([1, 2], { type: "linear", rounds: 2, reversalRound: 0 }, traded, "2027");
    expect(picks.map((pick) => pick.ownerId)).toEqual([2, 2, 1, 2]);
  });
});
