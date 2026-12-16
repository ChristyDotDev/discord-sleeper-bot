import type { Game, League, Matchup, NflState, Player } from "./sleeper.js";

export interface Problem {
  rosterId: number;
  slot: string;
  /** Null for an empty slot. */
  playerId: string | null;
  reason: string;
}

export interface Schedule {
  byeTeams: Set<string>;
  startedTeams: Set<string>;
}

const RESERVE_SLOTS = new Set(["BN", "IR", "TAXI"]);
const EMPTY_SLOT = "0";
const INJURY_LABELS: Record<string, string> = {
  Questionable: "questionable",
  Doubtful: "doubtful",
  Out: "out",
  IR: "on injured reserve",
  PUP: "on the PUP list",
  Sus: "suspended",
  NA: "not active",
  COV: "on the COVID list",
};

/** The NFL week to check, or null when the linked league's season isn't being played. */
export function reportWeek(league: League, state: NflState): number | null {
  const playing = league.status === "in_season" || league.status === "post_season";
  return playing && state.season === league.season && state.week > 0 ? state.week : null;
}

export function scheduleFor(games: Game[], week: number): Schedule {
  const allTeams = new Set(games.flatMap((game) => [game.home, game.away]));
  const thisWeek = games.filter((game) => game.week === week);
  const playing = new Set(thisWeek.flatMap((game) => [game.home, game.away]));
  const started = thisWeek.filter((game) => game.status !== "pre_game").flatMap((game) => [game.home, game.away]);
  return { byeTeams: new Set([...allTeams].filter((team) => !playing.has(team))), startedTeams: new Set(started) };
}

export function findLineupProblems(
  matchups: Matchup[],
  rosterPositions: string[],
  players: Record<string, Player>,
  schedule: Schedule | null,
): Problem[] {
  const slots = rosterPositions.filter((slot) => !RESERVE_SLOTS.has(slot));
  return matchups
    .filter((matchup) => matchup.matchup_id !== null)
    .sort((a, b) => a.roster_id - b.roster_id)
    .flatMap((matchup) =>
      slots.flatMap((slot, index): Problem[] => {
        const playerId = matchup.starters?.[index] ?? EMPTY_SLOT;
        const at = { rosterId: matchup.roster_id, slot };
        if (playerId === EMPTY_SLOT) return [{ ...at, playerId: null, reason: "empty slot" }];

        const player = players[playerId];
        if (!player) return [];
        if (player.team && schedule?.startedTeams.has(player.team)) return [];

        const reasons: string[] = [];
        if (!player.team) reasons.push("not on an NFL team");
        else if (schedule?.byeTeams.has(player.team)) reasons.push("bye week");
        if (player.injury) reasons.push(INJURY_LABELS[player.injury] ?? player.injury.toLowerCase());
        return reasons.length ? [{ ...at, playerId, reason: reasons.join(", ") }] : [];
      }),
    );
}
