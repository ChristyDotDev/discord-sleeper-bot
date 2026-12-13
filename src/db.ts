import { neon } from "@neondatabase/serverless";

export type Query = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

/** Every operation takes a guild ID. Nothing here may list or search across guilds. */
export interface LeagueStore {
  getLeague(guildId: string): Promise<string | null>;
  setLeague(guildId: string, leagueId: string): Promise<void>;
}

export function createStore(query: Query): LeagueStore {
  return {
    async getLeague(guildId) {
      const rows = await query("select league_id from guild_leagues where guild_id = $1", [guildId]);
      return (rows[0]?.league_id as string | undefined) ?? null;
    },
    async setLeague(guildId, leagueId) {
      await query(
        `insert into guild_leagues (guild_id, league_id) values ($1, $2)
         on conflict (guild_id) do update set league_id = excluded.league_id, updated_at = now()`,
        [guildId, leagueId],
      );
    },
  };
}

export function neonStore(): LeagueStore {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = neon(url);
  return createStore((text, params) => sql.query(text, params));
}
