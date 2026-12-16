import { expect, test } from "vitest";
import { formatRecord, luckTable } from "../src/luck.js";

const game = (roster_id: number, matchup_id: number | null, points: number) => ({
  roster_id, matchup_id, points, starters: [], starters_points: [],
});

test("counts real and all-play results", () => {
  const rows = luckTable([[game(1, 1, 120), game(2, 1, 100), game(3, 2, 110), game(4, 2, 90)]]);
  const byId = Object.fromEntries(rows.map((row) => [row.rosterId, row]));
  expect(byId[2]!.actual).toEqual({ wins: 0, losses: 1, ties: 0 });
  expect(byId[2]!.allPlay).toEqual({ wins: 1, losses: 2, ties: 0 });
  // Team 2 outscored a third of the league, so it "should" have a third of a win.
  expect(byId[2]!.luck).toBeCloseTo(-1 / 3);
  expect(byId[3]!.luck).toBeCloseTo(1 / 3);
});

test("a tied score is a tie in both records, worth half a win", () => {
  const [a, b] = luckTable([[game(1, 1, 100), game(2, 1, 100)]]);
  expect(a!.actual).toEqual({ wins: 0, losses: 0, ties: 1 });
  expect(a!.allPlay).toEqual({ wins: 0, losses: 0, ties: 1 });
  expect([a!.luck, b!.luck]).toEqual([0, 0]);
});

test("teams without a matchup are left out of that week", () => {
  const rows = luckTable([[game(1, 1, 100), game(2, 1, 90), game(3, null, 500)]]);
  expect(rows.map((row) => row.rosterId).sort()).toEqual([1, 2]);
  expect(rows.find((row) => row.rosterId === 1)!.allPlay).toEqual({ wins: 1, losses: 0, ties: 0 });
});

test("equal luck puts the weaker all-play team first", () => {
  const weeks = [[game(1, 1, 100), game(2, 1, 90), game(3, 2, 80), game(4, 2, 70)]];
  const rows = luckTable([...weeks, ...weeks]);
  expect(rows.map((row) => row.rosterId)).toEqual([3, 4, 1, 2]);
});

test("formats records, showing ties only when there are some", () => {
  expect(formatRecord({ wins: 9, losses: 5, ties: 0 })).toBe("9-5");
  expect(formatRecord({ wins: 9, losses: 4, ties: 1 })).toBe("9-4-1");
});
