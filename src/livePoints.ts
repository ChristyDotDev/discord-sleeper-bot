import type { League, Matchup, NflState, Player, Roster } from "./sleeper.js";

const FLEX_SLOTS: Record<string, string[]> = {
  FLEX: ["RB", "WR", "TE"],
  SUPER_FLEX: ["QB", "RB", "WR", "TE"],
  REC_FLEX: ["WR", "TE"],
  WRRB_FLEX: ["RB", "WR"],
  IDP_FLEX: ["DL", "LB", "DB"],
};
const RESERVE_SLOTS = new Set(["BN", "IR", "TAXI"]);

/** The regular season week being played that Max PF does not include yet, or null. */
export function liveWeek(league: League, state: NflState): number | null {
  const { last_scored_leg = 0, playoff_week_start = 0 } = league.settings;
  const week = last_scored_leg + 1;
  const playing =
    league.status === "in_season" &&
    state.season === league.season &&
    state.season_type === "regular" &&
    week <= state.week;
  return playing && (playoff_week_start === 0 || week < playoff_week_start) ? week : null;
}

/** The most points a team could have scored with its best legal lineup. */
export function bestLineupPoints(
  points: Record<string, number>,
  players: Record<string, Player>,
  rosterPositions: string[],
): number {
  const slots = rosterPositions
    .filter((slot) => !RESERVE_SLOTS.has(slot))
    .map((slot) => new Set(FLEX_SLOTS[slot] ?? [slot]));
  const filledBy: (string | undefined)[] = slots.map(() => undefined);

  // Finds the player a slot, moving players already placed to other slots if that makes room.
  const place = (id: string, tried: Set<number>): boolean => {
    for (const [index, allowed] of slots.entries()) {
      if (tried.has(index) || !players[id]?.positions.some((position) => allowed.has(position))) continue;
      tried.add(index);
      const current = filledBy[index];
      if (current === undefined || place(current, tried)) {
        filledBy[index] = id;
        return true;
      }
    }
    return false;
  };

  // Taking players from highest score to lowest, and keeping everyone who fits, gives the best total.
  let total = 0;
  for (const [id, score] of Object.entries(points).sort(([, a], [, b]) => b - a)) {
    if (score > 0 && place(id, new Set())) total += score;
  }
  return total;
}

/** Copies the rosters with the live week's best lineup added to each team's Max PF. */
export function addLivePoints(
  rosters: Roster[],
  matchups: Matchup[],
  players: Record<string, Player>,
  rosterPositions: string[],
): Roster[] {
  const byRoster = new Map(matchups.map((matchup) => [matchup.roster_id, matchup.players_points ?? {}]));
  return rosters.map((roster) => {
    const live = bestLineupPoints(byRoster.get(roster.roster_id) ?? {}, players, rosterPositions);
    return { ...roster, settings: { ...roster.settings, ppts: (roster.settings.ppts ?? 0) + live } };
  });
}
