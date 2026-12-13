# Tasks: League Commands

## Phase 1: Setup

- [x] T001 Project config: `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `vercel.json`
- [x] T002 Test workflow in `.github/workflows/test.yml`

## Phase 2: Foundational

- [x] T003 Table definition in `schema.sql` and guild-scoped store in `src/db.ts`
- [x] T004 Guild isolation tests in `tests/db.test.ts`
- [x] T005 Sleeper client and player name cache in `src/sleeper.ts`, tests in `tests/sleeper.test.ts`
- [x] T006 Signature check, replies and message splitting in `src/discord.ts`, tests in `tests/discord.test.ts`

## Phase 3: /link-league

- [x] T007 Command definitions and link handler in `src/commands.ts`, tests in `tests/commands.test.ts`
- [x] T008 Request entry point in `api/interactions.ts`, tests in `tests/interactions.test.ts`

## Phase 4: /tankathon

- [x] T009 Anonymised reference league fixtures in `tests/fixtures/seasons.json`
- [x] T010 Draft order logic in `src/draftOrder.ts`, tests in `tests/draftOrder.test.ts`
- [x] T011 Tankathon handler in `src/commands.ts`

## Phase 5: /donuts

- [x] T012 Donut logic in `src/donuts.ts`, tests in `tests/donuts.test.ts`
- [x] T013 Donuts handler in `src/commands.ts`

## Phase 6: Polish

- [x] T014 Command registration in `scripts/register.ts`
- [x] T015 Setup and invite steps in `README.md`
- [x] T016 Type check, full test suite, and a read-only run against the real league
