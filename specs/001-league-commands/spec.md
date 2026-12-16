# Spec: League Commands

**Created**: 2026-12-13 | **Status**: Draft

## Overview

A small Discord bot that can be added to any server. Each server links one Sleeper league, then
anyone in it can see the league's "donuts" (starters who scored 0) and projected draft order.

## User Scenarios

1. **Link**: A server manager runs `/link-league 123456`. The bot confirms with the league's name
   and season. Running it again with another ID replaces the link.
2. **Donuts**: A member runs `/donuts` and sees, week by week, which teams started a player who
   scored 0, and who the player was.
3. **Tankathon**: A member runs `/tankathon` and sees the projected first round:

   ```
   1.01  Alex
   1.02  Sam (Jordan)     <- Sam owns the pick; it was originally Jordan's
   ```

4. **Not linked**: A member runs `/donuts` or `/tankathon` before a league is linked and is told to
   use `/link-league`.

## Functional Requirements

### General

- **FR-1**: The bot can be installed in any server through a Discord invite link, with no
  per-server setup beyond `/link-league`.
- **FR-2**: Each server has at most one linked league, stored by guild ID. A command only ever uses
  the link belonging to the server it was run in. Two servers may link the same league.
- **FR-3**: Commands only work inside a server, not in direct messages.
- **FR-4**: If Sleeper is unavailable or returns bad data, the bot replies with a short, plain
  error containing no internal details.
- **FR-5**: Teams are shown by their Sleeper display name. A team with no owner is shown as
  `Team <roster number>`.
- **FR-6**: Results too long for one Discord message are split without losing any entries.

### /link-league

- **FR-7**: Takes a required league ID. By default, only members with Manage Server can use it.
- **FR-8**: The ID is checked with Sleeper before saving. An invalid or unknown ID gets an error and
  leaves any existing link unchanged.

### /donuts

- **FR-9**: Lists every completed week of the linked league's season in which a team started a
  player who scored exactly 0, grouped by week, with the team and player names.
- **FR-10**: A starter counts whatever the reason for the 0, including byes and injuries. Empty
  lineup slots and negative scores do not count.
- **FR-11**: The week in progress is left out. So are teams with no matchup that week, such as
  those already out of the playoffs.
- **FR-12**: If there are no donuts, the bot says so.

### /tankathon

- **FR-13**: Original draft slots are ordered by the stage each team went out, then by regular season
  Max PF, lowest first, within each stage:
  1. teams that missed the playoffs
  2. teams knocked out in each playoff round, earliest round first
  3. the losing finalist
  4. the champion

  Consolation and placement games (such as the 3rd and 5th place games) do not affect the order.
  Ties go to the team with the lower actual points for, then the lower roster number.
- **FR-14**: While the season is still being played, the order is a projection. Teams currently
  outside the playoff places count as having missed the playoffs. Playoff teams not yet knocked out
  come after every eliminated team, ordered by Max PF. The reply says it is a projection.
- **FR-15**: Only the first round is shown. Leagues that use an auction draft are told there is no
  draft order.
- **FR-16**: Each pick shows its current owner. If it has been traded, the original owner follows in
  brackets. A pick traded back to its original owner has no brackets.
- **FR-17**: The next draft is the following season's, unless the linked league has not yet drafted
  this season. In that case it is this season's draft, ordered by the previous season's results.
- **FR-18**: If no Max PF exists yet, the bot says the order is not available.
- **FR-19**: Each pick shows the original team's Max PF and its gap above the team one slot earlier. The
  first team in each stage has no gap, because stage outranks Max PF.
- **FR-20**: During a regular season week, each team's best possible lineup from that week's live scores
  is added to its Max PF, and the reply says so. Playoff places still come from completed weeks.
- **FR-21**: A pick shows 🔒 once nothing left to play can move it: non-playoff teams once the regular
  season ends; teams knocked out in a playoff round once every game in that round is decided; the
  finalists once the final is decided. Placement games do not count.

## Constraints

- Free tiers only, preferably Vercel for hosting and Supabase or similar for the database.
- The only stored data is the guild ID, its league ID and timestamps.
- Sleeper's API is public and read-only, so no Sleeper login is needed.

## Success Criteria

- **SC-1**: A new server can go from invite to a working `/tankathon` in under two minutes.
- **SC-2**: For the reference league, the ordering rule reproduces the actual
  2024, 2025 and 2026 draft orders from the season before each, and `/donuts` matches its scores.
- **SC-3**: Automated tests show that one server's link is never used by or shown to another.
- **SC-4**: Commands never show Discord's "application did not respond" error in normal use.
- **SC-5**: Running cost is $0 a month.

## Out of Scope

Scheduled posts, multiple leagues per server, draft lottery odds, a web dashboard, and
automatically following a league to its new ID each season (run `/link-league` again).
