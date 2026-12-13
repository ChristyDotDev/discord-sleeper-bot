import type { LeagueStore } from "./db.js";
import { escapeMarkdown } from "./discord.js";
import { findDonuts, lastCompletedWeek } from "./donuts.js";
import { buildPicks, draftFormat, maxPoints, rankSlots, type Slot } from "./draftOrder.js";
import { addLivePoints, liveWeek } from "./livePoints.js";
import { teamNames, type League, type Roster, type Sleeper } from "./sleeper.js";

const MANAGE_SERVER = "32";
const serverOnly = { type: 1, contexts: [0], integration_types: [0] };

export const commandDefinitions = [
  {
    ...serverOnly,
    name: "link-league",
    description: "Link this server to a Sleeper league",
    default_member_permissions: MANAGE_SERVER,
    options: [{ type: 3, name: "league_id", description: "Your Sleeper league ID", required: true, max_length: 30 }],
  },
  { ...serverOnly, name: "donuts", description: "List every week a team started a player who scored 0" },
  { ...serverOnly, name: "tankathon", description: "Show the projected draft order" },
];

export interface Deps {
  store: LeagueStore;
  sleeper: Sleeper;
}

export interface Command {
  name: string;
  guildId: string;
  options: Record<string, unknown>;
}

const NOT_LINKED = "No league is linked to this server yet. Use `/link-league` to add one.";

export async function runCommand(command: Command, deps: Deps): Promise<string> {
  switch (command.name) {
    case "link-league":
      return linkLeague(command, deps);
    case "donuts":
      return withLeague(command, deps, donuts);
    case "tankathon":
      return withLeague(command, deps, tankathon);
    default:
      return "I don't know that command.";
  }
}

async function linkLeague({ guildId, options }: Command, { store, sleeper }: Deps): Promise<string> {
  const leagueId = String(options.league_id ?? "").trim();
  const league = /^\d{1,30}$/.test(leagueId) ? await sleeper.league(leagueId) : null;
  if (!league) {
    return "I couldn't find that league. The ID is the long number in your league's web address on sleeper.com.";
  }
  await store.setLeague(guildId, leagueId);
  return `Linked **${escapeMarkdown(league.name)}** (${league.season} season).`;
}

async function withLeague(
  { guildId }: Command,
  { store, sleeper }: Deps,
  run: (league: League, sleeper: Sleeper) => Promise<string>,
): Promise<string> {
  const leagueId = await store.getLeague(guildId);
  if (!leagueId) return NOT_LINKED;
  const league = await sleeper.league(leagueId);
  if (!league) return "Sleeper no longer has the linked league. Use `/link-league` to link another.";
  return run(league, sleeper);
}

async function donuts(league: League, sleeper: Sleeper): Promise<string> {
  const lastWeek = lastCompletedWeek(league, await sleeper.nflState());
  if (lastWeek < 1) return `No weeks of the ${league.season} season have finished yet.`;

  const weeks = Array.from({ length: lastWeek }, (_, index) => index + 1);
  const [rosters, users, matchups] = await Promise.all([
    sleeper.rosters(league.league_id),
    sleeper.users(league.league_id),
    Promise.all(weeks.map((week) => sleeper.matchups(league.league_id, week))),
  ]);
  const found = weeks.flatMap((week, index) => findDonuts(week, matchups[index] ?? []));
  if (found.length === 0) return `No donuts in the ${league.season} season so far.`;

  const players = await sleeper.players();
  const teams = teamNames(rosters, users);
  const lines = [`🍩 **${escapeMarkdown(league.name)}: ${league.season} donuts** (${found.length})`];
  for (const week of weeks) {
    const inWeek = found.filter((donut) => donut.week === week);
    if (inWeek.length === 0) continue;
    lines.push("", `**Week ${week}**`);
    for (const rosterId of new Set(inWeek.map((donut) => donut.rosterId))) {
      const names = inWeek
        .filter((donut) => donut.rosterId === rosterId)
        .map((donut) => escapeMarkdown(players[donut.playerId]?.name ?? `Player ${donut.playerId}`));
      lines.push(`${teamLabel(teams, rosterId)}: ${names.join(", ")}`);
    }
  }
  return lines.join("\n");
}

async function tankathon(league: League, sleeper: Sleeper): Promise<string> {
  const notDrafted = league.status === "pre_draft" || league.status === "drafting";
  const targetSeason = notDrafted ? league.season : String(Number(league.season) + 1);
  const unavailable = `The ${targetSeason} draft order isn't available yet, because there are no Max PF scores to base it on.`;

  const previousId = league.previous_league_id;
  const source = notDrafted ? (previousId && previousId !== "0" ? await sleeper.league(previousId) : null) : league;
  if (!source) return unavailable;

  const [scoredRosters, bracket, rosters, users, drafts, traded, state] = await Promise.all([
    sleeper.rosters(source.league_id),
    sleeper.winnersBracket(source.league_id),
    sleeper.rosters(league.league_id),
    sleeper.users(league.league_id),
    sleeper.drafts(league.league_id),
    sleeper.tradedPicks(league.league_id),
    sleeper.nflState(),
  ]);
  const live = liveWeek(source, state);
  const sourceRosters = live ? await withLiveWeek(source, scoredRosters, live, sleeper) : scoredRosters;
  if (sourceRosters.every((roster) => maxPoints(roster) === 0)) return unavailable;

  const format = draftFormat(league, drafts, targetSeason);
  if (format.type === "auction") return "This league uses an auction draft, so there is no draft order.";

  const teams = teamNames(rosters, users);
  const slots = rankSlots(source, sourceRosters, bracket);
  const picks = buildPicks(slots.map((slot) => slot.rosterId), format, traded, targetSeason);
  const lines = [`🏈 **${escapeMarkdown(league.name)}: ${targetSeason} draft order**`];
  if (source.status !== "complete") {
    lines.push(`*Projection: ${live ? `includes live week ${live} scores` : "the season is still being played"}.*`);
  }
  lines.push("*Round 1 shows the original team's Max PF, and how far it is above the team before it.*");
  for (const pick of picks) {
    if (pick.position === 1) lines.push("", `**Round ${pick.round}**`);
    const original = pick.ownerId === pick.originalId ? "" : ` (${teamLabel(teams, pick.originalId)})`;
    const number = `${pick.round}.${String(pick.position).padStart(2, "0")}`;
    const slot = pick.round === 1 ? slots[pick.position - 1] : undefined;
    lines.push(`\`${number}\` ${teamLabel(teams, pick.ownerId)}${original}${slot ? maxPfLabel(slot) : ""}`);
  }
  return lines.join("\n");
}

async function withLiveWeek(league: League, rosters: Roster[], week: number, sleeper: Sleeper): Promise<Roster[]> {
  const [matchups, players] = await Promise.all([sleeper.matchups(league.league_id, week), sleeper.players()]);
  return addLivePoints(rosters, matchups, players, league.roster_positions ?? []);
}

function maxPfLabel({ maxPf, gap }: Slot): string {
  return ` · ${maxPf.toFixed(2)}${gap === null ? "" : ` · +${gap.toFixed(2)}`}`;
}

function teamLabel(teams: Map<number, string>, rosterId: number): string {
  return escapeMarkdown(teams.get(rosterId) ?? `Team ${rosterId}`);
}
