create table if not exists guild_leagues (
  guild_id   text primary key,
  league_id  text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
