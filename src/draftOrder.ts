import type { BracketMatch, Draft, League, Roster, TradedPick } from "./sleeper.js";

export interface Pick {
  round: number;
  /** Position within the round, starting at 1. */
  position: number;
  ownerId: number;
  originalId: number;
}

export interface Slot {
  rosterId: number;
  maxPf: number;
  /** Max PF above the team one slot earlier, or null for the first team in each stage. */
  gap: number | null;
}

export interface DraftFormat {
  type: string;
  rounds: number;
  reversalRound: number;
}

const DYNASTY = 2;

export function maxPoints(roster: Roster): number {
  return (roster.settings.ppts ?? 0) + (roster.settings.ppts_decimal ?? 0) / 100;
}

function pointsFor(roster: Roster): number {
  return (roster.settings.fpts ?? 0) + (roster.settings.fpts_decimal ?? 0) / 100;
}

function byStanding(a: Roster, b: Roster): number {
  const wins = (r: Roster) => (r.settings.wins ?? 0) + (r.settings.ties ?? 0) / 2;
  return wins(b) - wins(a) || pointsFor(b) - pointsFor(a) || a.roster_id - b.roster_id;
}

function regularSeasonOver(league: League): boolean {
  const { last_scored_leg = 0, playoff_week_start = 0 } = league.settings;
  return league.status === "complete" || (playoff_week_start > 0 && last_scored_leg >= playoff_week_start - 1);
}

function playoffTeams(league: League, rosters: Roster[], bracket: BracketMatch[]): Set<number> {
  const seeded = bracket.flatMap((match) => [match.t1, match.t2]).filter((id) => typeof id === "number");
  if (regularSeasonOver(league) && seeded.length > 0) return new Set(seeded);

  const standings = [...rosters].sort(byStanding);
  const divisionWinners: Roster[] = [];
  if ((league.settings.divisions ?? 0) > 0) {
    const seen = new Set<number | undefined>();
    for (const roster of standings) {
      if (seen.has(roster.settings.division)) continue;
      seen.add(roster.settings.division);
      divisionWinners.push(roster);
    }
  }
  const seeds = [...divisionWinners, ...standings.filter((roster) => !divisionWinners.includes(roster))];
  return new Set(seeds.slice(0, league.settings.playoff_teams ?? 0).map((roster) => roster.roster_id));
}

/** Teams from first pick to last: stage exited, then Max PF, lowest first. */
export function rankSlots(league: League, rosters: Roster[], bracket: BracketMatch[]): Slot[] {
  const inPlayoffs = playoffTeams(league, rosters, bracket);
  const stage = (id: number): number => {
    if (!inPlayoffs.has(id)) return 0;
    // Placement games are played by teams that are already out.
    const loss = bracket.find((match) => match.l === id && (match.p === undefined || match.p === 1));
    return loss ? loss.r : Number.MAX_SAFE_INTEGER;
  };
  const ordered = [...rosters].sort(
    (a, b) =>
      stage(a.roster_id) - stage(b.roster_id) ||
      maxPoints(a) - maxPoints(b) ||
      pointsFor(a) - pointsFor(b) ||
      a.roster_id - b.roster_id,
  );
  return ordered.map((roster, index) => {
    const before = ordered[index - 1];
    // Stage comes before Max PF, so a gap between teams in different stages would mean nothing.
    const comparable = before && stage(before.roster_id) === stage(roster.roster_id);
    const maxPf = maxPoints(roster);
    return { rosterId: roster.roster_id, maxPf, gap: comparable ? maxPf - maxPoints(before) : null };
  });
}

/** Uses the next draft's own settings if it exists, otherwise the latest draft's. */
export function draftFormat(league: League, drafts: Draft[], targetSeason: string): DraftFormat {
  const next = drafts.find((draft) => draft.season === targetSeason);
  const draft = next ?? [...drafts].sort((a, b) => Number(b.season) - Number(a.season))[0];
  const format = {
    type: draft?.type ?? "linear",
    rounds: draft?.settings.rounds ?? league.settings.draft_rounds ?? 0,
    reversalRound: draft?.settings.reversal_round ?? 0,
  };
  // A dynasty startup draft is long and usually snake, and says nothing about the rookie drafts after it.
  const rookieRounds = league.settings.draft_rounds;
  if (!next && league.settings.type === DYNASTY && rookieRounds && rookieRounds !== format.rounds) {
    return { type: "linear", rounds: rookieRounds, reversalRound: 0 };
  }
  return format;
}

export function buildPicks(slots: number[], format: DraftFormat, traded: TradedPick[], season: string): Pick[] {
  const owners = new Map(
    traded
      .filter((pick) => pick.season === season)
      .map((pick) => [`${pick.round}:${pick.roster_id}`, pick.owner_id]),
  );
  const picks: Pick[] = [];
  let reversed = false;
  for (let round = 1; round <= format.rounds; round++) {
    // Snake flips every round, except that a reversal round repeats the one before it.
    if (format.type === "snake" && round > 1 && round !== format.reversalRound) reversed = !reversed;
    const order = reversed ? [...slots].reverse() : slots;
    order.forEach((originalId, index) => {
      const ownerId = owners.get(`${round}:${originalId}`) ?? originalId;
      picks.push({ round, position: index + 1, ownerId, originalId });
    });
  }
  return picks;
}
