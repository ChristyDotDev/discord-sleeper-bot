import { createPublicKey, verify } from "node:crypto";

const API = "https://discord.com/api/v10";
const MESSAGE_LIMIT = 2000;
/** DER header that turns Discord's raw 32-byte Ed25519 key into one Node can read. */
const ED25519_DER_PREFIX = "302a300506032b6570032100";

export function isValidSignature(
  publicKeyHex: string,
  signatureHex: string | null,
  timestamp: string | null,
  body: string,
): boolean {
  if (!signatureHex || !timestamp || !/^[0-9a-f]{128}$/i.test(signatureHex)) return false;
  const key = createPublicKey({
    key: Buffer.from(ED25519_DER_PREFIX + publicKeyHex, "hex"),
    format: "der",
    type: "spki",
  });
  return verify(null, Buffer.from(timestamp + body), key, Buffer.from(signatureHex, "hex"));
}

/** Stops names from being read as Discord formatting. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\*_~`|>#[\]()<]/g, "\\$&");
}

/** Splits on line breaks so that no entry is lost or cut in half. */
export function splitMessage(text: string, limit = MESSAGE_LIMIT): string[] {
  const messages: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    let rest = line;
    while (rest.length > limit) {
      if (current) messages.push(current);
      current = "";
      messages.push(rest.slice(0, limit));
      rest = rest.slice(limit);
    }
    const joined = current ? `${current}\n${rest}` : rest;
    if (joined.length > limit) {
      messages.push(current);
      current = rest;
    } else {
      current = joined;
    }
  }
  if (current.trim()) messages.push(current);
  return messages;
}

/** Replaces the "thinking..." message, then posts any overflow after it. */
export async function reply(appId: string, interactionToken: string, text: string): Promise<void> {
  const webhook = `${API}/webhooks/${appId}/${interactionToken}`;
  const [first = "Nothing to show.", ...rest] = splitMessage(text);
  await send("PATCH", `${webhook}/messages/@original`, first);
  for (const message of rest) await send("POST", webhook, message);
}

async function send(method: string, url: string, content: string): Promise<void> {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(10_000),
  });
  // The URL holds the interaction token, so it must stay out of the error.
  if (!response.ok) throw new Error(`Discord returned ${response.status}`);
}
