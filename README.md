# Discord Sleeper Bot

A small Discord bot for [Sleeper](https://sleeper.com) fantasy football leagues.

| Command | What it does |
|---|---|
| `/link-league <league_id>` | Links the server to a Sleeper league. Needs Manage Server. |
| `/donuts` | Lists every week a team started a player who scored 0. |
| `/luck` | Compares each team's record with its all-play record, to show who the schedule has helped. |
| `/median-luck` | Like `/luck`, with a second game each week against the league median score. |
| `/injury-report` | Lists empty slots, byes and injuries in this week's starting lineups. Injury statuses can be up to a day old. |
| `/tankathon` | Shows the projected first round: stage exited, then regular season Max PF. Traded picks show the original owner in brackets. Includes Max PF and the gap to the team before, with live scores during the regular season. 🔒 marks picks that can no longer move. |

Sleeper gives a league a new ID each season, so run `/link-league` again after it rolls over.

## Setup

Everything here is free. Use Node 22 (`nvm use 22`) and run `npm install` first.

1. **Discord**: create an application at <https://discord.com/developers/applications>. You will need its
   Application ID, Public Key, and a token from the Bot page.
2. **Neon**: create a project at <https://neon.com>, run `schema.sql` in its SQL editor, and copy the
   pooled connection string.
3. **Vercel**: import this repository at <https://vercel.com/new>. Add `DISCORD_PUBLIC_KEY`,
   `DISCORD_APP_ID` and `DATABASE_URL` as environment variables, then deploy.
4. **Connect them**: in the Discord application's General Information page, set the Interactions
   Endpoint URL to `https://<your-project>.vercel.app/api/interactions`. Discord checks it when you save.
5. **Register the commands**: copy `.env.example` to `.env.local`, fill in `DISCORD_APP_ID` and
   `DISCORD_BOT_TOKEN`, and run `npm run register`. It prints the invite link.

The bot token is only used in step 5. Keep it on your machine and out of Vercel.

## Development

```
npm test
npm run typecheck
```

Rules for changes are in `.specify/memory/constitution.md`. The spec is in `specs/001-league-commands/`.
