import { expect, test } from "vitest";
import { bestLineupPoints, liveWeek } from "../src/livePoints.js";
import { league } from "./helpers.js";

const player = (...positions: string[]) => ({ name: "", positions, team: null, injury: null });

test("uses the best bench players and respects positions", () => {
  const players = { qb1: player("QB"), qb2: player("QB"), rb: player("RB"), wr: player("WR") };
  const points = { qb1: 30, qb2: 25, rb: 10, wr: 12 };
  expect(bestLineupPoints(points, players, ["QB", "FLEX", "BN", "BN"])).toBe(42);
  expect(bestLineupPoints(points, players, ["QB", "SUPER_FLEX", "BN", "BN"])).toBe(55);
});

test("moves players between overlapping flex slots to fit the best lineup", () => {
  const players = { wr: player("WR"), rb: player("RB"), te: player("TE") };
  expect(bestLineupPoints({ wr: 20, rb: 10, te: 9 }, players, ["WRRB_FLEX", "REC_FLEX"])).toBe(30);
  expect(bestLineupPoints({ wr: 20, te: 9 }, players, ["REC_FLEX", "WRRB_FLEX"])).toBe(29);
});

test("ignores negative scores, unknown players and empty weeks", () => {
  expect(bestLineupPoints({ rb: -2, ghost: 50 }, { rb: player("RB") }, ["RB", "FLEX"])).toBe(0);
  expect(bestLineupPoints({}, {}, ["QB"])).toBe(0);
});

test("only an unscored regular season week is live", () => {
  const at = (last_scored_leg: number, status = "in_season") =>
    league({ status, settings: { last_scored_leg, playoff_week_start: 15 } });
  const state = { season: "2026", season_type: "regular", week: 14 };
  expect(liveWeek(at(13), state)).toBe(14);
  expect(liveWeek(at(14), state)).toBeNull();
  expect(liveWeek(at(14), { ...state, week: 15 })).toBeNull();
  expect(liveWeek(at(13, "complete"), state)).toBeNull();
  expect(liveWeek(at(13), { ...state, season: "2027" })).toBeNull();
});
