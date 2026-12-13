# Discord Sleeper Bot Constitution

## Core Principles

### I. Never Cross Guild Lines

Data, settings and messages belonging to one Discord guild MUST never be readable from, or sent
to, another guild. Every stored guild record and every query for one MUST be scoped by guild ID.

### II. Never Share Secrets

Tokens, keys and credentials MUST never appear in code, commits, logs, error output or Discord
messages. They are supplied through environment variables or the host's secret store.

### III. Test All Changes

Every behavior change MUST include automated tests, and the full suite MUST pass before merge.
Changes that touch guild data MUST include a test proving one guild cannot reach another's.

### IV. Free Hosting and Infrastructure

All hosting, storage and other infrastructure MUST run on free tiers. Anything that costs money,
or can start billing automatically, MUST NOT be used.

## Governance

Every plan and change is checked against these principles. To amend them, edit this file and bump
the version: major for removing or redefining a principle, minor for adding one, patch for wording.

**Version**: 1.0.0 | **Ratified**: 2026-12-13 | **Last Amended**: 2026-12-13
