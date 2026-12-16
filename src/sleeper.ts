import { getCache } from "@vercel/functions";

export interface League {
  league_id: string;
  name: string;
  season: string;
  status: string;
  previous_league_id: string | null;
  roster_positions?: string[];
  settings: {
    type?: number;
    playoff_teams?: number;
    playoff_week_start?: number;
    divisions?: number;
    last_scored_leg?: number;
  };
}

export interface Roster {
  roster_id: number;
  owner_id: string | null;
  settings: {
    wins?: number;
    losses?: number;
    ties?: number;
    fpts?: number;
    fpts_decimal?: number;
    /** Regular season Max PF. */
    ppts?: number;
    ppts_decimal?: number;
    division?: number;
  };
}

export interface User {
  user_id: string;
  display_name: string;
}

export interface BracketMatch {
  /** Round, starting at 1. */
  r: number;
  t1?: number | null;
  t2?: number | null;
  /** Winning and losing roster IDs, null until played. */
  w?: number | null;
  l?: number | null;
  /** The place this match decides: 1 is the final, 3 and 5 are placement games. */
  p?: number;
}

export interface Draft {
  season: string;
  status: string;
  type: string;
}

export interface TradedPick {
  season: string;
  round: number;
  /** The team the pick originally belonged to. */
  roster_id: number;
  /** The roster that owns it now. */
  owner_id: number;
}

export interface Matchup {
  roster_id: number;
  matchup_id: number | null;
  /** The team's score for the week. */
  points?: number | null;
  starters: string[] | null;
  starters_points: (number | null)[] | null;
  /** Scores for the whole roster, bench included. */
  players_points?: Record<string, number> | null;
}

export interface Player {
  name: string;
  positions: string[];
  /** NFL team code, or null for a free agent. */
  team: string | null;
  /** Sleeper's injury status, such as "Questionable" or "IR", or null when healthy. */
  injury: string | null;
}

export interface Game {
  week: number;
  home: string;
  away: string;
  /** "pre_game" until kickoff, then "in_game" and "complete". */
  status: string;
}

export interface NflState {
  season: string;
  season_type: string;
  week: number;
}

export interface Sleeper {
  league(id: string): Promise<League | null>;
  rosters(id: string): Promise<Roster[]>;
  users(id: string): Promise<User[]>;
  winnersBracket(id: string): Promise<BracketMatch[]>;
  drafts(id: string): Promise<Draft[]>;
  tradedPicks(id: string): Promise<TradedPick[]>;
  matchups(id: string, week: number): Promise<Matchup[]>;
  nflState(): Promise<NflState>;
  players(): Promise<Record<string, Player>>;
  schedule(season: string): Promise<Game[]>;
}

const BASE = "https://api.sleeper.app/v1";
/** Not in Sleeper's documented API, so callers must cope without it. */
const SCHEDULE_BASE = "https://api.sleeper.app/schedule/nfl/regular";
const PLAYER_CACHE_KEY = "sleeper-players-v2";
const ONE_DAY_SECONDS = 24 * 60 * 60;

/** Sleeper answers unknown IDs with a 404 or a null body; both become null. */
async function get<T>(path: string, timeoutMs = 10_000, base = BASE): Promise<T | null> {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Sleeper returned ${response.status}`);
  return (await response.json()) as T | null;
}

async function getList<T>(path: string): Promise<T[]> {
  const value = await get<T[]>(path);
  return Array.isArray(value) ? value : [];
}

/** For lists a league always has, where an empty answer means bad data. */
async function getRequiredList<T>(path: string): Promise<T[]> {
  const list = await getList<T>(path);
  if (list.length === 0) throw new Error("Sleeper returned an empty list");
  return list;
}

interface RawPlayer {
  full_name?: string;
  first_name?: string;
  last_name?: string;
  fantasy_positions?: string[] | null;
  team?: string | null;
  injury_status?: string | null;
}

async function players(): Promise<Record<string, Player>> {
  try {
    const cached = await getCache().get(PLAYER_CACHE_KEY);
    if (cached) return cached as Record<string, Player>;
  } catch {
    console.warn("Player cache read failed");
  }

  const raw = await get<Record<string, RawPlayer>>("/players/nfl", 30_000);
  if (!raw) throw new Error("Sleeper returned no players");
  const slim: Record<string, Player> = {};
  for (const [id, player] of Object.entries(raw)) {
    const name = player.full_name || `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim() || id;
    slim[id] = {
      name,
      positions: player.fantasy_positions ?? [],
      team: player.team ?? null,
      injury: player.injury_status ?? null,
    };
  }

  try {
    await getCache().set(PLAYER_CACHE_KEY, slim, { ttl: ONE_DAY_SECONDS });
  } catch {
    console.warn("Player cache write failed");
  }
  return slim;
}

export const sleeper: Sleeper = {
  league: (id) => get(`/league/${id}`),
  rosters: (id) => getRequiredList(`/league/${id}/rosters`),
  users: (id) => getList(`/league/${id}/users`),
  winnersBracket: (id) => getList(`/league/${id}/winners_bracket`),
  drafts: (id) => getList(`/league/${id}/drafts`),
  tradedPicks: (id) => getList(`/league/${id}/traded_picks`),
  matchups: (id, week) => getList(`/league/${id}/matchups/${week}`),
  async nflState() {
    const state = await get<NflState>("/state/nfl");
    if (!state) throw new Error("Sleeper returned no NFL state");
    return state;
  },
  players,
  async schedule(season) {
    const games = await get<Game[]>(`/${season}`, 10_000, SCHEDULE_BASE);
    return Array.isArray(games) ? games : [];
  },
};

export function teamNames(rosters: Roster[], users: User[]): Map<number, string> {
  const byUser = new Map(users.map((user) => [user.user_id, user.display_name]));
  return new Map(
    rosters.map((roster) => [
      roster.roster_id,
      (roster.owner_id && byUser.get(roster.owner_id)) || `Team ${roster.roster_id}`,
    ]),
  );
}
