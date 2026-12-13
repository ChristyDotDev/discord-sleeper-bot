import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const pending: Promise<unknown>[] = [];
vi.mock("@vercel/functions", () => ({
  waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  getCache: () => ({ get: async () => null, set: async () => {} }),
}));
vi.mock("../src/db.js", () => ({
  neonStore: () => {
    throw new Error("could not connect to postgres://user:hunter2@host");
  },
}));
const { POST } = await import("../api/interactions.js");

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const timestamp = "1700000000";

function request(body: unknown, signature?: string | null) {
  const text = JSON.stringify(body);
  const headers = new Headers({ "x-signature-timestamp": timestamp });
  const valid = sign(null, Buffer.from(timestamp + text), privateKey).toString("hex");
  if (signature !== null) headers.set("x-signature-ed25519", signature ?? valid);
  return new Request("https://example.test/api/interactions", { method: "POST", headers, body: text });
}

beforeEach(() => {
  pending.length = 0;
  vi.stubEnv("DISCORD_PUBLIC_KEY", publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex"));
  vi.stubEnv("DISCORD_APP_ID", "app");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("rejects missing, malformed and wrong signatures", async () => {
  for (const signature of [null, "nope", "0".repeat(128)]) {
    expect((await POST(request({ type: 1 }, signature))).status).toBe(401);
  }
});

test("answers Discord's ping", async () => {
  expect(await (await POST(request({ type: 1 }))).json()).toEqual({ type: 1 });
});

test("refuses direct messages", async () => {
  const response = await POST(request({ type: 2, token: "t", data: { name: "donuts" } }));
  expect((await response.json()).data.content).toContain("only work inside a server");
  expect(pending).toHaveLength(0);
});

test("defers at once, and leaks nothing when a command fails", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);

  const response = await POST(request({ type: 2, token: "secret-token", guild_id: "g", data: { name: "donuts" } }));
  expect(await response.json()).toEqual({ type: 5 });
  await Promise.all(pending);

  expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string).content).toContain("Something went wrong");
  expect(JSON.stringify([log.mock.calls, fetchMock.mock.calls.map((call) => call[1])])).not.toMatch(/hunter2|secret-token/);
});
