import { expect, test } from "vitest";
import { findLineupProblems, reportWeek, scheduleFor } from "../src/injuryReport.js";
import { league } from "./helpers.js";

const player = (team: string | null, injury: string | null = null) => ({ name: "", positions: [], team, injury });
const players = {
  ok: player("KC"),
  q: player("KC", "Questionable"),
  ir: player("BUF", "IR"),
  bye: player("MIA"),
  fa: player(null),
  odd: player("KC", "DNR"),
};
const matchup = (starters: string[], matchup_id: number | null = 1) => ({ roster_id: 1, matchup_id, starters, starters_points: [] });
const slots = ["QB", "RB", "WR", "FLEX", "BN", "IR", "TAXI"];
const games = [
  { week: 15, home: "KC", away: "BUF", status: "pre_game" },
  { week: 15, home: "NYJ", away: "NE", status: "complete" },
  { week: 14, home: "MIA", away: "NYJ", status: "complete" },
];

test("flags every kind of problem with its slot and reason", () => {
  const problems = findLineupProblems([matchup(["0", "q", "bye", "fa"])], slots, players, scheduleFor(games, 15));
  expect(problems.map(({ slot, playerId, reason }) => [slot, playerId, reason])).toEqual([
    ["QB", null, "empty slot"],
    ["RB", "q", "questionable"],
    ["WR", "bye", "bye week"],
    ["FLEX", "fa", "not on an NFL team"],
  ]);
});

test("names injuries clearly, and passes unknown statuses through", () => {
  const reasons = findLineupProblems([matchup(["ir", "odd", "ok", "ok"])], slots, players, null).map((p) => p.reason);
  expect(reasons).toEqual(["on injured reserve", "dnr"]);
});

test("skips games already started, but never an empty slot", () => {
  const started = scheduleFor(games.map((game) => ({ ...game, status: "in_game" })), 15);
  expect(findLineupProblems([matchup(["q", "ir", "0", "ok"])], slots, players, started).map((p) => p.reason)).toEqual(["empty slot"]);
});

test("skips teams without a matchup, and short starter lists count as empty", () => {
  expect(findLineupProblems([matchup(["0"], null)], slots, players, null)).toEqual([]);
  expect(findLineupProblems([matchup(["ok", "ok"])], slots, players, null).map((p) => p.slot)).toEqual(["WR", "FLEX"]);
});

test("only reports a season that is being played", () => {
  const state = { season: "2026", season_type: "regular", week: 15 };
  expect(reportWeek(league({ status: "in_season" }), state)).toBe(15);
  expect(reportWeek(league({ status: "post_season" }), state)).toBe(15);
  expect(reportWeek(league({ status: "complete" }), state)).toBeNull();
  expect(reportWeek(league({ status: "in_season", season: "2025" }), state)).toBeNull();
});
