import { expect, test } from "vitest";
import { findDonuts, lastCompletedWeek } from "../src/donuts.js";
import { fixtures, league } from "./helpers.js";

test("counts only exact zeros from real starters", () => {
  const matchup = {
    roster_id: 1,
    matchup_id: 1,
    starters: ["zero", "negative", "0", "scored", "unknown"],
    starters_points: [0, -2, 0, 12.5, null],
  };
  expect(findDonuts(3, [matchup])).toEqual([{ week: 3, rosterId: 1, playerId: "zero" }]);
});

test("skips teams with no matchup", () => {
  expect(findDonuts(16, [{ roster_id: 1, matchup_id: null, starters: ["a"], starters_points: [0] }])).toEqual([]);
});

test("finds the real week 8 donuts", () => {
  const counts: Record<number, number> = {};
  for (const { rosterId } of findDonuts(8, fixtures.week8)) counts[rosterId] = (counts[rosterId] ?? 0) + 1;
  expect(counts).toEqual({ 1: 1, 2: 4, 6: 1, 7: 1 });
});

test("leaves out the week in progress", () => {
  const current = league({ status: "in_season", settings: { last_scored_leg: 14 } });
  expect(lastCompletedWeek(current, { season: "2026", season_type: "regular", week: 14 })).toBe(13);
  expect(lastCompletedWeek(league(), { season: "2027", season_type: "pre", week: 1 })).toBe(17);
  expect(lastCompletedWeek(league({ status: "pre_draft", settings: {} }), { season: "2026", season_type: "off", week: 0 })).toBe(0);
});
