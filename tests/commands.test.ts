import { expect, test } from "vitest";
import { commandDefinitions, runCommand } from "../src/commands.js";
import { fakeSleeper, season, testStore } from "./helpers.js";

const run = (deps: Parameters<typeof runCommand>[1], name: string, guildId = "guild-a", league_id?: string) =>
  runCommand({ name, guildId, options: { league_id } }, deps);

async function setup(overrides: Parameters<typeof fakeSleeper>[0] = {}) {
  const { store } = await testStore();
  return { store, sleeper: fakeSleeper(overrides) };
}

test("only /link-league is limited to Manage Server, and all are server-only", () => {
  expect(commandDefinitions.map((c) => [c.name, "default_member_permissions" in c && c.default_member_permissions])).toEqual([
    ["link-league", "32"],
    ["donuts", false],
    ["tankathon", false],
    ["luck", false],
    ["median-luck", false],
    ["injury-report", false],
  ]);
  expect(commandDefinitions.every((c) => c.contexts.length === 1 && c.contexts[0] === 0)).toBe(true);
});

test("a bad ID keeps the existing link", async () => {
  const deps = await setup();
  expect(await run(deps, "link-league", "guild-a", "2026")).toContain("Reference League");
  for (const bad of ["999", "abc", "../players/nfl", ""]) {
    expect(await run(deps, "link-league", "guild-a", bad)).toContain("couldn't find that league");
  }
  expect(await deps.store.getLeague("guild-a")).toBe("2026");
});

test("a league linked in one guild is never used in another", async () => {
  const deps = await setup();
  await run(deps, "link-league", "guild-a", "2026");
  for (const command of ["donuts", "tankathon", "luck", "median-luck", "injury-report"]) {
    expect(await run(deps, command, "guild-b")).toContain("No league is linked");
  }
  await run(deps, "link-league", "guild-b", "2024");
  expect(await run(deps, "tankathon", "guild-a")).toContain("2027 first round");
  expect(await run(deps, "tankathon", "guild-b")).toContain("2025 first round");
});

test("/tankathon shows the first round, with original owners in brackets", async () => {
  const deps = await setup();
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "tankathon");
  const picks = text.split("\n").filter((line) => /^`\d\.\d\d`/.test(line));
  expect(picks).toHaveLength(10);
  const moved = season("2026").tradedPicks.filter((p) => p.season === "2027" && p.round === 1 && p.roster_id !== p.owner_id);
  expect(moved.length).toBeGreaterThan(0);
  expect(picks.filter((line) => line.includes("(Manager"))).toHaveLength(moved.length);
  expect(text).toContain("Projection");
  // The first team in each stage has no gap.
  expect(picks[0]).toMatch(/ · 1502\.74$/);
  expect(picks[1]).toMatch(/ · 1514\.30 · \+11\.56$/);
  expect(picks[4]).toMatch(/ · 1795\.84$/);
});

test("/tankathon uses last season when this season has not drafted", async () => {
  const base = fakeSleeper();
  const deps = await setup({
    league: async (id) => {
      const found = await base.league(id);
      return found && id === "2026" ? { ...found, status: "pre_draft" } : found;
    },
  });
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "tankathon");
  expect(text).toContain("2026 first round");
  expect(text).not.toContain("Projection");
});

test("/tankathon says so when there is no Max PF", async () => {
  const deps = await setup({ rosters: async () => [{ roster_id: 1, owner_id: null, settings: {} }] });
  await run(deps, "link-league", "guild-a", "2026");
  expect(await run(deps, "tankathon")).toContain("isn't available yet");
});

test("/donuts groups by week, and handles none", async () => {
  const deps = await setup();
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "donuts");
  expect(text).toContain("**Week 8**");
  expect(text).toContain("(7)");
  const none = { ...deps, sleeper: fakeSleeper({ matchups: async () => [] }) };
  expect(await run(none, "donuts")).toContain("No donuts");
});

test("/tankathon adds the live week's best lineups to Max PF", async () => {
  const base = fakeSleeper();
  const deps = await setup({
    league: async (id) => {
      const found = await base.league(id);
      return found && { ...found, roster_positions: ["QB", "BN"] };
    },
    matchups: async (_id, week) =>
      week === 14
        ? [{ roster_id: 1, matchup_id: 1, starters: ["low"], starters_points: [5], players_points: { low: 5, high: 20 } }]
        : [],
    players: async () => ({
      low: { name: "Low", positions: ["QB"], team: "KC", injury: null },
      high: { name: "High", positions: ["QB"], team: "KC", injury: null },
    }),
  });
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "tankathon");
  expect(text).toContain("includes live week 14 scores");
  // Team 1 goes from 1502.74 to 1522.74, which moves it behind team 3 on 1514.30.
  expect(text).toMatch(/`1\.01`.* · 1514\.30\n`1\.02`.* · 1522\.74 · \+8\.44/);
});

test("/injury-report lists problem starters by team, with the slot and reason", async () => {
  const base = fakeSleeper();
  const deps = await setup({
    league: async (id) => {
      const found = await base.league(id);
      return found && { ...found, roster_positions: ["QB", "WR", "FLEX", "BN"] };
    },
    nflState: async () => ({ season: "2026", season_type: "regular", week: 15 }),
    matchups: async () => [
      { roster_id: 2, matchup_id: 1, starters: ["qb", "0", "wr"], starters_points: [] },
      { roster_id: 1, matchup_id: 1, starters: ["qb", "wr", "rb"], starters_points: [] },
    ],
    players: async () => ({
      qb: { name: "Healthy QB", positions: ["QB"], team: "KC", injury: null },
      wr: { name: "Bye_WR", positions: ["WR"], team: "MIA", injury: "Questionable" },
      rb: { name: "Done RB", positions: ["RB"], team: "BUF", injury: "Out" },
    }),
    schedule: async () => [
      { week: 15, home: "KC", away: "BUF", status: "in_game" },
      { week: 14, home: "MIA", away: "KC", status: "complete" },
    ],
  });
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "injury-report");
  expect(text).toContain("week 15 injury report");
  expect(text).toMatch(/\*\*Manager \d+\*\*\n`WR` Bye\\_WR: bye week, questionable\n\n\*\*Manager \d+\*\*\n`WR` empty slot\n`FLEX` Bye\\_WR: bye week, questionable$/);
  expect(text).not.toContain("Done RB");
});

test("/injury-report copes without a schedule, and says when all is well", async () => {
  const deps = await setup({
    nflState: async () => ({ season: "2026", season_type: "regular", week: 15 }),
    schedule: async () => {
      throw new Error("Sleeper returned 404");
    },
  });
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "injury-report");
  expect(text).toContain("Couldn't load the NFL schedule");
  expect(text).toContain("Every starting lineup looks good");
});

test("/luck ranks teams over completed regular season weeks only", async () => {
  const asked: number[] = [];
  const game = (roster_id: number, matchup_id: number, points: number) => ({ roster_id, matchup_id, points, starters: [], starters_points: [] });
  const deps = await setup({
    nflState: async () => ({ season: "2026", season_type: "regular", week: 16 }),
    league: async (id) => {
      const found = await fakeSleeper().league(id);
      return found && { ...found, status: "post_season", settings: { ...found.settings, last_scored_leg: 15, playoff_week_start: 3 } };
    },
    matchups: async (_id, week) => {
      asked.push(week);
      return [game(1, 1, 100), game(2, 1, 90), game(3, 2, 80), game(4, 2, 70)];
    },
  });
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "luck");
  expect(asked.sort()).toEqual([1, 2]);
  expect(text).toContain("2026 luck** (weeks 1-2)");
  const rows = text.split("\n").filter((line) => line.startsWith("`"));
  expect(rows.map((line) => line.replace(/Manager \d+/, "M"))).toEqual([
    "`+1.3` M 🍀: 2-0, all-play 2-4",
    "`0.0` M: 0-2, all-play 0-6",
    "`0.0` M: 2-0, all-play 6-0",
    "`-1.3` M 💀: 0-2, all-play 4-2",
  ]);

  const median = (await run(deps, "median-luck")).split("\n").filter((line) => line.startsWith("`"));
  expect(median.map((line) => line.replace(/Manager \d+/, "M"))).toEqual([
    "`+0.7` M 🍀: 2-2 (2-0 H2H, 0-2 median), all-play 2-4",
    "`0.0` M: 0-4 (0-2 H2H, 0-2 median), all-play 0-6",
    "`0.0` M: 4-0 (2-0 H2H, 2-0 median), all-play 6-0",
    "`-0.7` M 💀: 2-2 (0-2 H2H, 2-0 median), all-play 4-2",
  ]);
});

test("/luck says so before any week has finished", async () => {
  const deps = await setup({ nflState: async () => ({ season: "2026", season_type: "regular", week: 1 }) });
  await run(deps, "link-league", "guild-a", "2026");
  expect(await run(deps, "luck")).toContain("No regular season weeks");
});
