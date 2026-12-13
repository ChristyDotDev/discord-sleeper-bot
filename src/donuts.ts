import type { League, Matchup, NflState } from "./sleeper.js";

export interface Donut {
  week: number;
  rosterId: number;
  playerId: string;
}

const EMPTY_SLOT = "0";

/** The last week whose games are all finished, or 0 if there is none. */
export function lastCompletedWeek(league: League, state: NflState): number {
  const lastScored = league.settings.last_scored_leg ?? 0;
  const inProgress =
    league.status !== "complete" && state.season === league.season && state.season_type === "regular";
  return inProgress ? Math.min(lastScored, state.week - 1) : lastScored;
}

export function findDonuts(week: number, matchups: Matchup[]): Donut[] {
  return matchups
    .filter((matchup) => matchup.matchup_id !== null)
    .flatMap((matchup) =>
      (matchup.starters ?? [])
        .filter((playerId, slot) => playerId !== EMPTY_SLOT && matchup.starters_points?.[slot] === 0)
        .map((playerId) => ({ week, rosterId: matchup.roster_id, playerId })),
    );
}
