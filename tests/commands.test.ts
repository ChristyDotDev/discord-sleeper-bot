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
  for (const command of ["donuts", "tankathon"]) {
    expect(await run(deps, command, "guild-b")).toContain("No league is linked");
  }
  await run(deps, "link-league", "guild-b", "2024");
  expect(await run(deps, "tankathon", "guild-a")).toContain("2027 draft order");
  expect(await run(deps, "tankathon", "guild-b")).toContain("2025 draft order");
});

test("/tankathon shows every pick, with original owners in brackets", async () => {
  const deps = await setup();
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "tankathon");
  const picks = text.split("\n").filter((line) => /^`\d\.\d\d`/.test(line));
  expect(picks).toHaveLength(40);
  const moved = season("2026").tradedPicks.filter((p) => p.season === "2027" && p.roster_id !== p.owner_id);
  expect(moved.length).toBeGreaterThan(0);
  expect(picks.filter((line) => line.includes("(Manager"))).toHaveLength(moved.length);
  expect(text).toContain("Projection");
  // Max PF and gaps appear in round 1 only. The first team in each stage has no gap.
  expect(picks.filter((line) => / · \d+\.\d\d/.test(line)).map((line) => line.slice(1, 2))).toEqual(Array(10).fill("1"));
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
  expect(text).toContain("2026 draft order");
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
    players: async () => ({ low: { name: "Low", positions: ["QB"] }, high: { name: "High", positions: ["QB"] } }),
  });
  await run(deps, "link-league", "guild-a", "2026");
  const text = await run(deps, "tankathon");
  expect(text).toContain("includes live week 14 scores");
  // Team 1 goes from 1502.74 to 1522.74, which moves it behind team 3 on 1514.30.
  expect(text).toMatch(/`1\.01`.* · 1514\.30\n`1\.02`.* · 1522\.74 · \+8\.44/);
});
