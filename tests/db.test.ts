import { expect, test } from "vitest";
import { testStore } from "./helpers.js";

test("each guild only ever sees its own league", async () => {
  const { store } = await testStore();
  await store.setLeague("guild-a", "111");
  expect(await store.getLeague("guild-b")).toBeNull();

  await store.setLeague("guild-b", "222");
  expect(await store.getLeague("guild-a")).toBe("111");
  expect(await store.getLeague("guild-b")).toBe("222");
});

test("relinking one guild leaves the others alone", async () => {
  const { db, store } = await testStore();
  await store.setLeague("guild-a", "111");
  await store.setLeague("guild-b", "111");
  await store.setLeague("guild-a", "333");
  expect(await store.getLeague("guild-a")).toBe("333");
  expect(await store.getLeague("guild-b")).toBe("111");
  expect((await db.query("select * from guild_leagues")).rows).toHaveLength(2);
});

test("a guild ID is data, never SQL", async () => {
  const { store } = await testStore();
  await store.setLeague("guild-a", "111");
  expect(await store.getLeague("' or '1'='1")).toBeNull();
});
