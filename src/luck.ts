import type { Matchup } from "./sleeper.js";

export interface Record {
  wins: number;
  losses: number;
  ties: number;
}

export interface LuckRow {
  rosterId: number;
  actual: Record;
  allPlay: Record;
  /** Real wins minus the wins the all-play rate says a team should have, ties counting half. */
  luck: number;
}

const blank = (): Record => ({ wins: 0, losses: 0, ties: 0 });
const winShare = ({ wins, losses, ties }: Record): number => {
  const games = wins + losses + ties;
  return games === 0 ? 0 : (wins + ties / 2) / games;
};

function tally(record: Record, mine: number, theirs: number): void {
  if (mine > theirs) record.wins++;
  else if (mine < theirs) record.losses++;
  else record.ties++;
}

/** One entry per week, holding that week's matchups. */
export function luckTable(weeks: Matchup[][]): LuckRow[] {
  const actual = new Map<number, Record>();
  const allPlay = new Map<number, Record>();
  const get = (map: Map<number, Record>, id: number) => map.get(id) ?? map.set(id, blank()).get(id)!;

  for (const matchups of weeks) {
    const playing = matchups.filter((matchup) => matchup.matchup_id !== null);
    for (const team of playing) {
      const score = team.points ?? 0;
      const opponent = playing.find((other) => other.matchup_id === team.matchup_id && other.roster_id !== team.roster_id);
      if (opponent) tally(get(actual, team.roster_id), score, opponent.points ?? 0);
      for (const other of playing) {
        if (other.roster_id !== team.roster_id) tally(get(allPlay, team.roster_id), score, other.points ?? 0);
      }
    }
  }

  return [...actual].map(([rosterId, record]) => {
    const games = record.wins + record.losses + record.ties;
    const everyone = get(allPlay, rosterId);
    return { rosterId, actual: record, allPlay: everyone, luck: record.wins + record.ties / 2 - winShare(everyone) * games };
  })
    .sort((a, b) => b.luck - a.luck || winShare(a.allPlay) - winShare(b.allPlay) || a.rosterId - b.rosterId);
}

export function formatRecord({ wins, losses, ties }: Record): string {
  return ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}
