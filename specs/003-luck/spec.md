# Spec: Luck

**Created**: 2026-12-16 | **Status**: Draft

## Overview

`/luck` shows which teams the schedule has helped or hurt, by comparing each team's real record with
its all-play record: the record it would have if it played every other team every week.

## User Scenario

A member runs `/luck` and sees every team, luckiest first:

```
+2.4  Team A  9-5, all-play 75-51
-1.8  Team B  5-9, all-play 77-49
```

## Functional Requirements

- **FR-1**: Uses the completed regular season weeks of the linked league's season. Playoff weeks and the
  week in progress are left out.
- **FR-2**: The real record counts head-to-head results from those weeks. A tied score is a tie.
- **FR-3**: Each week, a team gets an all-play win for every other playing team it outscored, a loss for
  every team that outscored it, and a tie for an equal score.
- **FR-4**: Luck is real wins minus expected wins. Expected wins are the all-play win rate times games
  played, with ties counting as half a win in both.
- **FR-5**: Teams are listed from luckiest to unluckiest, ties broken by all-play win rate (lower
  first, since a weaker team with the same luck is the more surprising), then roster number.
- **FR-6**: If no regular season week has finished, the bot says so.
- **FR-8**: `/median-luck` works the same way, but each week is two games: one against the real opponent
  and one against that week's median score among teams that played. Beating the median is a win,
  matching it is a tie. Each row shows the combined record, then the head-to-head and median records.
- **FR-7**: Uses the same server isolation, error handling and message splitting as the other commands.

## Success Criteria

- **SC-1**: For the reference league, real records match Sleeper's standings for the weeks counted.
- **SC-2**: Tests cover all-play counting, ties, teams without a matchup, and the ordering.

## Out of Scope

Luck from past seasons is
not shown.
