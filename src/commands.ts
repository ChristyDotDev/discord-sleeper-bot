import type { LeagueStore } from "./db.js";
import { escapeMarkdown } from "./discord.js";
import { findDonuts, lastCompletedWeek } from "./donuts.js";
import { firstRoundOwners, isAuction, maxPoints, rankSlots, type Slot } from "./draftOrder.js";
import { findLineupProblems, reportWeek, scheduleFor, type Schedule } from "./injuryReport.js";
import { addLivePoints, liveWeek } from "./livePoints.js";
import { formatRecord, luckTable } from "./luck.js";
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
  { ...serverOnly, name: "tankathon", description: "Show the projected first round draft order" },
  { ...serverOnly, name: "luck", description: "Compare each team's record with its record against everyone, every week" },
  {
    ...serverOnly,
    name: "median-luck",
    description: "Like /luck, with a second game each week against the league median",
  },
  { ...serverOnly, name: "injury-report", description: "List empty slots, byes and injuries in this week's starting lineups" },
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
    case "luck":
      return withLeague(command, deps, (league, sleeper) => luck(league, sleeper, false));
    case "median-luck":
      return withLeague(command, deps, (league, sleeper) => luck(league, sleeper, true));
    case "injury-report":
      return withLeague(command, deps, injuryReport);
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

  if (isAuction(drafts, targetSeason)) return "This league uses an auction draft, so there is no draft order.";

  const teams = teamNames(rosters, users);
  const slots = rankSlots(source, sourceRosters, bracket);
  const owners = firstRoundOwners(traded, targetSeason);
  const lines = [`🏈 **${escapeMarkdown(league.name)}: ${targetSeason} first round**`];
  if (source.status !== "complete") {
    lines.push(`*Projection: ${live ? `includes live week ${live} scores` : "the season is still being played"}.*`);
  }
  lines.push("*Shows the original team's Max PF, and how far it is above the team before it.*");
  if (slots.some((slot) => slot.locked)) lines.push("*🔒 Locked: results still to come can't move this pick.*");
  lines.push("");
  slots.forEach((slot, index) => {
    const ownerId = owners.get(slot.rosterId) ?? slot.rosterId;
    const original = ownerId === slot.rosterId ? "" : ` (${teamLabel(teams, slot.rosterId)})`;
    const number = `1.${String(index + 1).padStart(2, "0")}`;
    const lock = slot.locked ? " 🔒" : "";
    lines.push(`\`${number}\`${lock} ${teamLabel(teams, ownerId)}${original}${maxPfLabel(slot)}`);
  });
  return lines.join("\n");
}

async function luck(league: League, sleeper: Sleeper, withMedian: boolean): Promise<string> {
  const { playoff_week_start = 0 } = league.settings;
  const completed = lastCompletedWeek(league, await sleeper.nflState());
  const lastWeek = playoff_week_start > 0 ? Math.min(completed, playoff_week_start - 1) : completed;
  if (lastWeek < 1) return `No regular season weeks of the ${league.season} season have finished yet.`;

  const weeks = Array.from({ length: lastWeek }, (_, index) => index + 1);
  const [rosters, users, matchups] = await Promise.all([
    sleeper.rosters(league.league_id),
    sleeper.users(league.league_id),
    Promise.all(weeks.map((week) => sleeper.matchups(league.league_id, week))),
  ]);
  const rows = luckTable(matchups, withMedian);
  if (rows.length === 0) return `No regular season games of the ${league.season} season have been played yet.`;

  const teams = teamNames(rosters, users);
  const span = lastWeek === 1 ? "week 1" : `weeks 1-${lastWeek}`;
  const lines = [
    `🍀 **${escapeMarkdown(league.name)}: ${league.season} ${withMedian ? "median luck" : "luck"}** (${span})`,
    withMedian
      ? "*Two games a week, one against your opponent and one against the league median. Luck is wins minus the wins expected from playing every team every week.*"
      : "*Real wins minus the wins expected from playing every team every week.*",
    "",
  ];
  rows.forEach((row, index) => {
    const icon = index === 0 ? " 🍀" : index === rows.length - 1 ? " 💀" : "";
    // Rounding first stops float noise such as -0.00000001 showing as "-0.0".
    const rounded = Math.round(row.luck * 10) / 10 || 0;
    const luck = `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
    const split = withMedian ? ` (${formatRecord(row.headToHead)} H2H, ${formatRecord(row.median)} median)` : "";
    const record = `${formatRecord(row.actual)}${split}, all-play ${formatRecord(row.allPlay)}`;
    lines.push(`\`${luck}\` ${teamLabel(teams, row.rosterId)}${icon}: ${record}`);
  });
  return lines.join("\n");
}

async function injuryReport(league: League, sleeper: Sleeper): Promise<string> {
  const week = reportWeek(league, await sleeper.nflState());
  if (!week) return `The ${league.season} season isn't being played right now, so there are no lineups to check.`;

  const [matchups, rosters, users, players, schedule] = await Promise.all([
    sleeper.matchups(league.league_id, week),
    sleeper.rosters(league.league_id),
    sleeper.users(league.league_id),
    sleeper.players(),
    loadSchedule(sleeper, league.season, week),
  ]);
  const problems = findLineupProblems(matchups, league.roster_positions ?? [], players, schedule);
  const lines = [`🚑 **${escapeMarkdown(league.name)}: week ${week} injury report**`];
  lines.push(
    schedule
      ? "*Players whose games have started are left out.*"
      : "*Couldn't load the NFL schedule, so bye weeks and games already started weren't checked.*",
  );
  if (problems.length === 0) return [...lines, "", `Every starting lineup looks good for week ${week}.`].join("\n");

  const teams = teamNames(rosters, users);
  for (const rosterId of new Set(problems.map((problem) => problem.rosterId))) {
    lines.push("", `**${teamLabel(teams, rosterId)}**`);
    for (const problem of problems.filter((p) => p.rosterId === rosterId)) {
      const who = problem.playerId ? `${escapeMarkdown(players[problem.playerId]?.name ?? problem.playerId)}: ` : "";
      lines.push(`\`${problem.slot}\` ${who}${problem.reason}`);
    }
  }
  return lines.join("\n");
}

async function loadSchedule(sleeper: Sleeper, season: string, week: number): Promise<Schedule | null> {
  try {
    const games = await sleeper.schedule(season);
    return games.some((game) => game.week === week) ? scheduleFor(games, week) : null;
  } catch {
    return null;
  }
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
