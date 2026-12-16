import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createStore } from "../src/db.js";
import type { BracketMatch, Draft, League, Matchup, Roster, Sleeper, TradedPick, User } from "../src/sleeper.js";

interface Season {
  league: League;
  rosters: Roster[];
  bracket: BracketMatch[];
  drafts: (Draft & { draft_order: Record<string, number> })[];
  tradedPicks: TradedPick[];
}

export const fixtures = JSON.parse(readFileSync(new URL("./fixtures/seasons.json", import.meta.url), "utf8")) as {
  seasons: Season[];
  users: User[];
  week8: Matchup[];
};

export function season(year: string): Season {
  const found = fixtures.seasons.find(({ league }) => league.season === year);
  if (!found) throw new Error(`No fixture for ${year}`);
  return found;
}

export function roster(id: number, maxPf: number, wins = 0, pf = 0): Roster {
  return { roster_id: id, owner_id: null, settings: { wins, fpts: pf, ppts: maxPf } };
}

export function league(overrides: Partial<League> = {}): League {
  return {
    league_id: "1",
    name: "Test",
    season: "2026",
    status: "complete",
    previous_league_id: null,
    settings: { type: 2, playoff_teams: 2, playoff_week_start: 15, last_scored_leg: 17 },
    ...overrides,
  };
}

/** A Sleeper stand-in that answers from the fixtures. League IDs look like real ones: "2026", "2025"... */
export function fakeSleeper(overrides: Partial<Sleeper> = {}): Sleeper {
  const get = (id: string) => fixtures.seasons.find(({ league }) => league.season === id);
  return {
    league: async (id) => {
      const found = get(id);
      if (!found) return null;
      const previous = found.league.previous_league_id?.replace("league-", "") ?? null;
      return { ...found.league, league_id: id, previous_league_id: previous };
    },
    rosters: async (id) => get(id)?.rosters ?? [],
    users: async () => fixtures.users,
    winnersBracket: async (id) => get(id)?.bracket ?? [],
    drafts: async (id) => get(id)?.drafts ?? [],
    tradedPicks: async (id) => get(id)?.tradedPicks ?? [],
    matchups: async (_id, week) => (week === 8 ? fixtures.week8 : []),
    nflState: async () => ({ season: "2026", season_type: "regular", week: 14 }),
    players: async () => ({}),
    schedule: async () => [],
    ...overrides,
  };
}

export async function testStore() {
  const db = new PGlite();
  await db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const store = createStore(async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows);
  return { db, store };
}
