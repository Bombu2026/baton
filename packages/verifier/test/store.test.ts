import { describe, expect, test } from "bun:test";
import { parseReplay, serializeReplay, sha256, toHex, utf8 } from "@baton/engine";
import { MemoryStore, replayId } from "../src/store";
import { DAY, honestReplay, testPlayer } from "./fixtures";

describe("MemoryStore", () => {
  const first = honestReplay(testPlayer(10), 50);
  const second = honestReplay(testPlayer(11), 50);
  const otherDay = honestReplay(testPlayer(12), 50, 10, DAY + 1);

  test("publishes canonical text under its SHA-256 with an arrival rank", async () => {
    const store = new MemoryStore();
    const a = await store.publish(first);
    const b = await store.publish(second);
    expect(a.id).toBe(toHex(sha256(utf8(serializeReplay(first)))));
    expect(a.id).toBe(replayId(first));
    expect([a.height, b.height]).toEqual([0, 1]);
    expect(a.replay).toBe(serializeReplay(first));
    const parsed = parseReplay(a.replay);
    expect(parsed.ok && parsed.value).toEqual(first);
  });

  test("returns the existing entry when the same replay is published twice", async () => {
    const store = new MemoryStore();
    const a = await store.publish(first);
    const again = await store.publish({ ...first });
    expect(again).toEqual(a);
    expect((await store.list(DAY)).length).toBe(1);
  });

  test("lists one day in arrival order as an immutable snapshot", async () => {
    const store = new MemoryStore();
    await store.publish(second);
    await store.publish(otherDay);
    await store.publish(first);
    const day = await store.list(DAY);
    expect(day.map((e) => e.height)).toEqual([0, 2]);
    await store.publish(honestReplay(testPlayer(13), 50));
    expect(day.length).toBe(2);
    expect((await store.list(DAY)).length).toBe(3);
    expect((await store.list(DAY + 1)).map((e) => e.height)).toEqual([1]);
    expect(await store.list(DAY + 2)).toEqual([]);
  });
});
