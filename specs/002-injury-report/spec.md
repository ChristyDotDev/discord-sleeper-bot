# Spec: Injury Report

**Created**: 2026-12-16 | **Status**: Draft

## Overview

`/injury-report` lists every problem in this week's starting lineups across the linked league, so
managers can fix them before kickoff.

## User Scenario

A member runs `/injury-report` and sees, team by team, each problem starter with its lineup slot and
why it's a problem:

```
Team A
`QB`   Patrick Mahomes: questionable
`FLEX` empty slot
`WR`   Mike Evans: bye week
```

## Functional Requirements

- **FR-1**: Covers the current NFL week of the linked league's season, for every team with a matchup
  that week. Teams with a playoff bye or already eliminated are left out.
- **FR-2**: A starter is a problem if the slot is empty, the player's NFL team has a bye, the player is
  not on an NFL team, or Sleeper lists an injury status (Questionable, Doubtful, Out, IR, PUP,
  suspended, not active).
- **FR-3**: Players whose NFL game has already started are left out, since they can no longer be
  swapped. Empty slots are always shown.
- **FR-4**: Bench players are not checked.
- **FR-5**: If every lineup is fine, the bot says so. If the season is over or not started, it says so.
- **FR-6**: If the NFL schedule can't be loaded, the report still runs and says bye weeks and game
  starts weren't checked.
- **FR-7**: Uses the same server isolation, error handling and message splitting as the other commands.

## Success Criteria

- **SC-1**: For the reference league's current week, the report matches the problems found by hand.
- **SC-2**: Tests cover every kind of problem, started games, teams without a matchup, and a missing
  schedule.

## Known Limits

Sleeper asks that its player list, which holds injury statuses, be fetched at most once a day. Injury
statuses can therefore be up to 24 hours old.

## Out of Scope

Suggested replacements from the bench, scheduled reminders, and checking only the caller's own team.
