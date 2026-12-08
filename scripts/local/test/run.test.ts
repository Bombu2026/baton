import { describe, expect, test } from "bun:test";
import { APP_SALT_DEV, base58Encode, parseLink, parseReplay } from "@baton/engine";
import { gameForDay, registry } from "@baton/games";
import { settleDay } from "../../../packages/verifier/src/settle";
import { playLinkedRun } from "../lib/run";

const calendar = (day: number): string => gameForDay(day).definition.id;

async function walletAddress(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
  return base58Encode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
}

async function settle(day: number, run: string, link: string) {
  const opts = { day, appSalt: APP_SALT_DEV, gameForDay: calendar };
  return settleDay([{ id: "run", height: 10, replay: run }], [{ id: "link", height: 11, link }], registry, opts);
}

describe("playLinkedRun", () => {
  test("plays the calendar's game of the day and links the guest key to the wallet", async () => {
    const day = 20_796;
    const wallet = await walletAddress();
    const played = await playLinkedRun(day, wallet);
    expect(played.game).toBe(calendar(day));
    expect(played.wallet).toBe(wallet);
    expect(played.guest).not.toBe(wallet);
    const replay = parseReplay(played.run);
    expect(replay.ok && replay.value.player).toBe(played.guest);
    const link = parseLink(played.link);
    expect(link.ok && link.value.wallet).toBe(wallet);
    const settled = await settle(day, played.run, played.link);
    expect(settled.payable).toMatchObject({ id: "run", wallet, score: played.score, player: played.guest });
    expect(played.score).toBeGreaterThan(0);
  });

  test("each call draws a new guest key", async () => {
    const wallet = await walletAddress();
    const [a, b] = await Promise.all([playLinkedRun(20_796, wallet), playLinkedRun(20_796, wallet)]);
    expect(a.guest).not.toBe(b.guest);
  });

  test("a link signed for another day pays nobody", async () => {
    const wallet = await walletAddress();
    const played = await playLinkedRun(20_796, wallet);
    const stale = played.link.replace('"day":20796', '"day":20795');
    const settled = await settle(20_796, played.run, stale);
    expect(settled.payable).toBeNull();
  });

  test("refuses a wallet that is not a public key", async () => {
    expect(playLinkedRun(20_796, "not-a-key")).rejects.toThrow("wallet");
  });
});
