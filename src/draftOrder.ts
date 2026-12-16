import type { BracketMatch, Draft, League, Roster, TradedPick } from "./sleeper.js";

export interface Slot {
  rosterId: number;
  maxPf: number;
  /** Max PF above the team one slot earlier, or null for the first team in each stage. */
  gap: number | null;
  /** True once nothing left to play can move this team. */
  locked: boolean;
}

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
  // A stage's order is settled once every team in it is known, and Max PF is final.
  const mainBracket = bracket.filter((match) => match.p === undefined || match.p === 1);
  const decided = (round: number) =>
    mainBracket.filter((match) => match.r === round).every((match) => typeof match.l === "number");
  const final = mainBracket.find((match) => match.p === 1);
  const seasonOver = regularSeasonOver(league);
  const isLocked = (id: number): boolean => {
    const at = stage(id);
    if (!seasonOver) return false;
    if (at === 0) return true;
    if (at === Number.MAX_SAFE_INTEGER) return typeof final?.w === "number";
    return decided(at);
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
    return {
      rosterId: roster.roster_id,
      maxPf,
      gap: comparable ? maxPf - maxPoints(before) : null,
      locked: isLocked(roster.roster_id),
    };
  });
}

/** Checks the next draft if it exists, otherwise the league's latest one. */
export function isAuction(drafts: Draft[], targetSeason: string): boolean {
  const latest = [...drafts].sort((a, b) => Number(b.season) - Number(a.season))[0];
  return (drafts.find((draft) => draft.season === targetSeason) ?? latest)?.type === "auction";
}

/** Who holds each team's first-round pick, by the original team's roster ID. Untraded picks are absent. */
export function firstRoundOwners(traded: TradedPick[], season: string): Map<number, number> {
  return new Map(
    traded.filter((pick) => pick.season === season && pick.round === 1).map((pick) => [pick.roster_id, pick.owner_id]),
  );
}
