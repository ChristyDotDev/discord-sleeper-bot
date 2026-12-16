# Plan: Luck

**Spec**: [spec.md](spec.md) | **Created**: 2026-12-16

Same stack and request flow as [feature 001](../001-league-commands/plan.md). No database changes.

1. **Weeks**: 1 to the last completed week (`lastCompletedWeek` from `/donuts`), capped at the week before
   `playoff_week_start`.
2. **Data**: that many matchups calls, run in parallel. A matchup's `points` is the team's score.
3. **Logic**: `luckTable` in `src/luck.ts`, a pure function over the weeks' matchups.

## Constitution Check

| Principle | How it is met |
|---|---|
| Never cross guild lines | Uses the guild's own link through the existing `withLeague` path |
| Never share secrets | No new secrets or stored data |
| Test all changes | Unit tests for the counting and ordering, plus a command test |
| Free hosting and infrastructure | Sleeper requests only; no new services |
