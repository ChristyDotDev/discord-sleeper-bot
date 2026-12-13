import { commandDefinitions } from "../src/commands.js";

const { DISCORD_APP_ID: appId, DISCORD_BOT_TOKEN: token } = process.env;
if (!appId || !token) throw new Error("Set DISCORD_APP_ID and DISCORD_BOT_TOKEN in .env.local first.");

const response = await fetch(`https://discord.com/api/v10/applications/${appId}/commands`, {
  method: "PUT",
  headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
  body: JSON.stringify(commandDefinitions),
});
if (!response.ok) throw new Error(`Discord returned ${response.status}: ${await response.text()}`);

console.log(`Registered ${commandDefinitions.map(({ name }) => `/${name}`).join(", ")}`);
console.log(`Invite link: https://discord.com/oauth2/authorize?client_id=${appId}&scope=applications.commands`);
