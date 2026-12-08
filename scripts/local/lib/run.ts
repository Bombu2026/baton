import {
  APP_SALT_DEV,
  base58Encode,
  base64UrlEncode,
  createReplay,
  daySeed,
  linkMessage,
  parsePubkey,
  playerSeed,
  serializeLink,
  serializeReplay,
  simulate,
  type InputEvent,
} from "@baton/engine";
import { gameForDay, registry } from "@baton/games";
import { referenceBot as heliBot } from "../../../packages/games/src/helicopter-money/bot";
import { perfectBot as passBot } from "../../../packages/games/src/pass-the-baton/bot";
import { referenceBot as stackBot } from "../../../packages/games/src/stack-ranking/bot";
import { perfectBot as boxBot } from "../../../packages/games/src/suggestion-box/bot";

// One real run of the day's game, as the site deposits it: an invisible guest key drawn in
// memory plays with the game's own bot, then signs the day's link to a wallet. The guest
// private key is not extractable and dies with the process. The wallet signs nothing.

type Bot = (seed: Uint8Array) => { readonly events: readonly InputEvent[]; readonly ticks: number };
const BOTS: ReadonlyMap<string, Bot> = new Map<string, Bot>([
  ["pass-the-baton", passBot],
  ["suggestion-box", (seed) => boxBot(seed)],
  ["helicopter-money", heliBot],
  ["stack-ranking", stackBot],
]);

export type LinkedRun = {
  readonly day: number;
  readonly game: string;
  readonly guest: string;
  readonly wallet: string;
  readonly score: number;
  /** The run file as deposited. */
  readonly run: string;
  /** The link file as deposited. */
  readonly link: string;
};

const ED25519 = { name: "Ed25519" } as const;

export async function playLinkedRun(day: number, wallet: string, appSalt: Uint8Array = APP_SALT_DEV): Promise<LinkedRun> {
  const walletKey = parsePubkey(wallet);
  if (!walletKey.ok) throw new TypeError(`the wallet is not a public key: ${walletKey.error}`);
  const game = gameForDay(day).definition;
  const bot = BOTS.get(game.id);
  const def = registry.get(game.id);
  if (bot === undefined || def === undefined) throw new Error(`no bot for ${game.id}`);
  const pair = (await crypto.subtle.generateKey(ED25519, false, ["sign", "verify"])) as CryptoKeyPair;
  const guestKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const guest = base58Encode(guestKey);
  const seed = playerSeed(daySeed(day, appSalt), guestKey);
  const played = bot(seed);
  const sim = simulate(def, seed, played.events, played.ticks);
  if (!sim.ok) throw new Error(`the bot's run does not simulate: ${sim.error}`);
  const { ticksRun, score, stateHash } = sim.value;
  const run = serializeReplay(createReplay(def, { day, player: guest, events: played.events, ticks: ticksRun, score, stateHash }));
  const message = new Uint8Array(linkMessage(appSalt, day, guestKey, walletKey.value));
  const signature = new Uint8Array(await crypto.subtle.sign(ED25519, pair.privateKey, message));
  const link = serializeLink({ format: 1, guest, wallet, day, signature: base64UrlEncode(signature) });
  return { day, game: game.id, guest, wallet, score, run, link };
}
