# Plan: Injury Report

**Spec**: [spec.md](spec.md) | **Created**: 2026-12-16

## Approach

Same stack and request flow as [feature 001](../001-league-commands/plan.md). No database changes.

1. **Week**: Sleeper's NFL state week, when the linked league is in season or post-season and the
   state's season matches the league's.
2. **Lineups**: that week's matchups. The starter at index *i* fills the *i*-th slot of the league's
   `roster_positions`, ignoring bench, IR and taxi. `"0"` is an empty slot.
3. **Players**: the cached player list gains `team` and `injury_status` beside name and positions
   (cache key `sleeper-players-v2`, still refreshed once a day).
4. **Schedule**: `GET https://api.sleeper.app/schedule/nfl/regular/<season>` (undocumented). A team with
   no game that week has a bye; a game whose status is not `pre_game` has started.
5. **Logic**: `findLineupProblems` in `src/injuryReport.ts` is a pure function, tested without network.

## Constitution Check

| Principle | How it is met |
|---|---|
| Never cross guild lines | Uses the guild's own link through the existing `withLeague` path |
| Never share secrets | No new secrets or stored data |
| Test all changes | Unit tests for every problem type, plus a command test |
| Free hosting and infrastructure | Two extra Sleeper requests per command; no new services |
