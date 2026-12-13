import { waitUntil } from "@vercel/functions";
import { runCommand, type Command } from "../src/commands.js";
import { neonStore } from "../src/db.js";
import { isValidSignature, reply } from "../src/discord.js";
import { sleeper } from "../src/sleeper.js";

const PING = 1;
const COMMAND = 2;
const PONG = { type: 1 };
const THINKING = { type: 5 };
const PRIVATE = 64;

interface Interaction {
  type: number;
  token: string;
  guild_id?: string;
  data?: { name: string; options?: { name: string; value?: unknown }[] };
}

export async function POST(request: Request): Promise<Response> {
  const publicKey = process.env.DISCORD_PUBLIC_KEY;
  const appId = process.env.DISCORD_APP_ID;
  if (!publicKey || !appId) {
    console.error("Discord environment variables are not set");
    return new Response("Not configured", { status: 500 });
  }

  const body = await request.text();
  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  if (!isValidSignature(publicKey, signature, timestamp, body)) {
    return new Response("Invalid request signature", { status: 401 });
  }

  const interaction = JSON.parse(body) as Interaction;
  if (interaction.type === PING) return Response.json(PONG);
  if (interaction.type !== COMMAND || !interaction.data) return new Response("Unsupported", { status: 400 });
  if (!interaction.guild_id) return privateMessage("These commands only work inside a server.");

  const command: Command = {
    name: interaction.data.name,
    guildId: interaction.guild_id,
    options: Object.fromEntries((interaction.data.options ?? []).map(({ name, value }) => [name, value])),
  };
  waitUntil(respond(command, appId, interaction.token));
  return Response.json(THINKING);
}

async function respond(command: Command, appId: string, token: string): Promise<void> {
  let text: string;
  try {
    text = await runCommand(command, { store: neonStore(), sleeper });
  } catch (error) {
    logFailure(`/${command.name} failed`, error);
    text = "Something went wrong getting that. Please try again in a minute.";
  }
  try {
    await reply(appId, token, text);
  } catch (error) {
    logFailure("Reply failed", error);
  }
}

/** Logs only the error type: messages can contain connection strings or tokens. */
function logFailure(what: string, error: unknown): void {
  const safe = error instanceof Error && /^(Sleeper|Discord) returned /.test(error.message);
  console.error(what, safe ? error.message : error instanceof Error ? error.name : "Unknown error");
}

function privateMessage(content: string): Response {
  return Response.json({ type: 4, data: { content, flags: PRIVATE } });
}
