# Plan: League Commands

**Spec**: [spec.md](spec.md) | **Created**: 2026-12-13

## Technical Context

- **Language**: TypeScript (strict, ESM) on Node 22
- **Hosting**: Vercel Hobby, one function, no web framework
- **Database**: Neon Postgres, Free plan, one table
- **Runtime dependencies**: `@neondatabase/serverless`, `@vercel/functions`
- **Dev dependencies**: `typescript`, `vitest`, `tsx`, `@electric-sql/pglite`, `@types/node`

Discord signatures are checked with Node's built-in `crypto`, and Discord and Sleeper are called with
`fetch`, so neither needs an SDK.

## Architecture

```
Discord --POST--> /api/interactions --> verify signature --> "thinking..." reply (within 3s)
                                                 |
                                                 +--> waitUntil: run command --> edit the reply
                                                          |-- Neon (guild -> league)
                                                          +-- Sleeper API (read-only)
```

There is no always-on process. Discord sends each slash command as a signed web request.

## Design Decisions

1. **HTTP interactions, not a gateway bot.** A gateway bot needs an always-on host. This does not.
2. **Always defer.** Discord allows 3 seconds for a first response, and a cold database plus many
   Sleeper calls can exceed that. Every command defers, then edits its reply.
3. **Neon for storage.** The bot will often sit idle:

   | | When idle | Result |
   |---|---|---|
   | Supabase Free | Pauses after 1 week | Bot breaks until restored by hand |
   | Upstash Free | Archived after at least 14 days | Bot breaks in the offseason |
   | **Neon Free** | Sleeps after 5 minutes, wakes on the next query | Short delay, hidden by deferring |

4. **Draft logic is pure functions.** `draftOrder` and `donuts` take Sleeper data and return results,
   with no network or database access, so they can be tested against real seasons.
5. **Sleeper already supplies Max PF** (`ppts` + `ppts_decimal`). For the reference league's 2025
   season it equals the optimal lineup totals for the regular season weeks only. No need to compute it.
6. **Player names are cached.** Sleeper's player list is large. Only an ID-to-name map is kept, in
   Vercel Runtime Cache for 24 hours (2 MB limit per item). If the cache is unavailable, fetch again.

## Data Model

```sql
create table guild_leagues (
  guild_id   text primary key,
  league_id  text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

Only `src/db.ts` touches this table. It exposes `getLeague(guildId)` and `setLeague(guildId, leagueId)`,
and nothing that lists or searches across guilds.

## Draft Order Algorithm

1. Find the source season: the linked league if it has drafted this season, otherwise its
   `previous_league_id`.
2. Choose the playoff teams: those in the winners bracket if it exists, otherwise the top
   `playoff_teams` by wins, then points for.
3. Give each team a stage: 0 if it missed the playoffs; the round it lost in; or last if it is still
   alive or champion. Ignore placement games (`p` other than 1).
4. Sort by stage, Max PF, points for, then roster number.
5. Expand into rounds using the draft `type`, `rounds` and `reversal_round`.
6. Apply `traded_picks` for the target season, matching on round and original `roster_id`.

The bracket is used only once the regular season is over or Sleeper has already seeded it. Until every
playoff round is decided, the reply is labelled as a projection.

## Files

```
api/interactions.ts        Entry point: verify, route, defer
src/discord.ts             Signature check, edit and follow-up replies, message splitting
src/sleeper.ts             Typed Sleeper client with timeouts and player name cache
src/db.ts                  getLeague / setLeague
src/draftOrder.ts          Pure draft order logic
src/donuts.ts              Pure donut logic
src/commands.ts            The three command handlers and their definitions
scripts/register.ts        Registers the commands with Discord (run by hand)
schema.sql
tests/                     Unit tests and fixtures
README.md                  Setup and invite steps
.env.example               Variable names only
```

## Testing

- **Draft order**: fixtures from the reference league's 2023 to 2025 seasons must reproduce its actual
  2024 to 2026 draft orders. Also cover snake, traded-back picks, ties and an unfinished bracket.
- **Donuts**: a zero, a negative, an empty slot, a bye, a team with no matchup and a week in progress.
- **Guild isolation**: real SQL against in-memory Postgres (PGlite). Two guilds link different leagues,
  and each only ever sees its own.
- **Requests**: bad or missing signatures get a 401; direct messages are refused; a failed link keeps
  the old one; errors reveal no internal details.
- Fixtures have Sleeper usernames and user IDs replaced with made-up ones.

## Constitution Check

| Principle | How it is met |
|---|---|
| Never cross guild lines | The guild ID comes only from the signed Discord request; primary key on guild ID; isolation test |
| Never share secrets | Vercel environment variables; `.env*` ignored by git except `.env.example`; interaction tokens never logged; replies never include raw errors |
| Test all changes | Vitest suite must pass before merge, run by GitHub Actions |
| Free hosting and infrastructure | Vercel Hobby and Neon Free, with no card attached and no paid add-ons |

All replies disable mentions, so a Sleeper team name such as `@everyone` cannot ping a server.

## Environment Variables

| Name | Used by |
|---|---|
| `DISCORD_PUBLIC_KEY`, `DISCORD_APP_ID` | The function |
| `DATABASE_URL` | The function |
| `DISCORD_BOT_TOKEN` | `scripts/register.ts` only; kept on your machine, never set in Vercel |

## Risks

- **Vercel Hobby is for personal, non-commercial use.** Going over its limits pauses the project
  rather than billing. The bot would have to move if it were ever monetised.
- **Sleeper's bracket and Max PF fields are lightly documented.** The fixture tests pin down the
  behavior we rely on.
