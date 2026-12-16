import type { Matchup } from "./sleeper.js";

export interface Record {
  wins: number;
  losses: number;
  ties: number;
}

export interface LuckRow {
  rosterId: number;
  /** Head-to-head results, plus the median games when they are counted. */
  actual: Record;
  headToHead: Record;
  median: Record;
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

function medianOf(scores: number[]): number {
  const sorted = [...scores].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * One entry per week, holding that week's matchups. With `withMedian`, every team also plays the
 * week's median score, so each week counts as two games.
 */
export function luckTable(weeks: Matchup[][], withMedian = false): LuckRow[] {
  const headToHead = new Map<number, Record>();
  const median = new Map<number, Record>();
  const allPlay = new Map<number, Record>();
  const get = (map: Map<number, Record>, id: number) => map.get(id) ?? map.set(id, blank()).get(id)!;

  for (const matchups of weeks) {
    const playing = matchups.filter((matchup) => matchup.matchup_id !== null);
    const middle = medianOf(playing.map((team) => team.points ?? 0));
    for (const team of playing) {
      const score = team.points ?? 0;
      const opponent = playing.find((other) => other.matchup_id === team.matchup_id && other.roster_id !== team.roster_id);
      if (!opponent) continue;
      tally(get(headToHead, team.roster_id), score, opponent.points ?? 0);
      tally(get(median, team.roster_id), score, middle);
      for (const other of playing) {
        if (other.roster_id !== team.roster_id) tally(get(allPlay, team.roster_id), score, other.points ?? 0);
      }
    }
  }

  return [...headToHead].map(([rosterId, h2h]) => {
    const vsMedian = get(median, rosterId);
    const record = withMedian ? add(h2h, vsMedian) : h2h;
    const games = record.wins + record.losses + record.ties;
    const everyone = get(allPlay, rosterId);
    const luck = record.wins + record.ties / 2 - winShare(everyone) * games;
    return { rosterId, actual: record, headToHead: h2h, median: vsMedian, allPlay: everyone, luck };
  })
    .sort((a, b) => b.luck - a.luck || winShare(a.allPlay) - winShare(b.allPlay) || a.rosterId - b.rosterId);
}

function add(a: Record, b: Record): Record {
  return { wins: a.wins + b.wins, losses: a.losses + b.losses, ties: a.ties + b.ties };
}

export function formatRecord({ wins, losses, ties }: Record): string {
  return ties ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}
