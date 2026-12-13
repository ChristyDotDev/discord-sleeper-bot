import { afterEach, expect, test, vi } from "vitest";
import { escapeMarkdown, reply, splitMessage } from "../src/discord.js";

afterEach(() => vi.unstubAllGlobals());

test("splits long text without losing a line", () => {
  const text = Array.from({ length: 300 }, (_, index) => `line ${index}`).join("\n");
  const parts = splitMessage(text);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every((part) => part.length <= 2000)).toBe(true);
  expect(parts.join("\n")).toBe(text);
});

test("splits a single oversized line", () => {
  expect(splitMessage("x".repeat(4500)).map((part) => part.length)).toEqual([2000, 2000, 500]);
});

test("escapes formatting in names", () => {
  expect(escapeMarkdown("_the_*GOAT*")).toBe("\\_the\\_\\*GOAT\\*");
});

test("never allows mentions, and keeps the token out of errors", async () => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  await reply("app", "secret-token", "@everyone");
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string).allowed_mentions).toEqual({ parse: [] });

  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
  await expect(reply("app", "secret-token", "hi")).rejects.toThrow(/^Discord returned 500$/);
});
