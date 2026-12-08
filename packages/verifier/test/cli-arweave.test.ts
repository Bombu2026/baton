import { beforeAll, describe, expect, test } from "bun:test";
import { clusterConfig } from "@baton/chain";
import { concatBytes, engineId, sha256, toHex, utf8, type GameDefinition, type Replay } from "@baton/engine";
import { buildDeposit, dayFilter, DEFAULT_GATEWAYS, SATURATION_ITEMS, type Network, type SignedItem } from "@baton/storage";
import { parseCliArgs, runCli, USAGE } from "../src/cli-core";
import { main } from "../src/cli";
import { gamesFromModule } from "../src/registry-loader";
import { toyGame } from "../../engine/src/testing/toy-game";
import { DAY, honestReplay, registry, testPlayer, toyCalendar, toyGamesModule } from "./fixtures";
import { linkOf, newGuest, type TestGuest } from "./link-fixtures";
import { CUTOFF, inDay } from "../../storage/test/day-fixtures";
import { fakeNetwork, gateway, hostedOf, type Hosted } from "../../storage/test/fake-gateway";
import { newSigner } from "../../storage/test/keys";

const games = { registry, gameForDay: toyCalendar };
const WALLET = testPlayer(800);
const [TURBO_GW, ARWEAVE_GW] = DEFAULT_GATEWAYS as [string, string];
const ARGS = ["--arweave", "mainnet", "--day", String(DAY)];

// The salt the command line settles `network` with.
function saltOf(network: Network): Uint8Array {
  const parsed = parseCliArgs(["--arweave", network, "--day", String(DAY)]);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value.salt;
}
const MAINNET_SALT = saltOf("mainnet");

describe("parseCliArgs --arweave", () => {
  test("reads the network and the day, with turbo-gateway.com and arweave.net by default", () => {
    expect(parseCliArgs(ARGS)).toEqual({
      ok: true,
      value: { path: "", day: DAY, limit: 1, maxReplays: null, salt: MAINNET_SALT, arweave: { network: "mainnet", gateways: DEFAULT_GATEWAYS } },
    });
  });

  test("salts each network with its program id: SHA-256(\"baton/app-salt/v1\" ‖ program id)", () => {
    for (const network of ["devnet", "mainnet"] as const) {
      const expected = sha256(concatBytes(utf8("baton/app-salt/v1"), clusterConfig(network).programId));
      expect(toHex(saltOf(network))).toBe(toHex(expected));
    }
    expect(toHex(saltOf("devnet"))).not.toBe(toHex(MAINNET_SALT));
  });

  test("refuses a --salt other than the network's, and accepts the network's own", () => {
    expect(parseCliArgs([...ARGS, "--salt", "ab".repeat(32)]).ok).toBe(false);
    expect(parseCliArgs([...ARGS, "--salt", toHex(MAINNET_SALT)]).ok).toBe(true);
  });

  test("takes other gateways as https origins, in the order given", () => {
    const parsed = parseCliArgs([...ARGS, "--gateways", "https://ar-io.dev,https://arweave.net"]);
    expect(parsed.ok && parsed.value.arweave?.gateways).toEqual(["https://ar-io.dev", "https://arweave.net"]);
  });

  test("refuses what it cannot read", () => {
    const refused: readonly (readonly string[])[] = [
      ["--arweave", "testnet", "--day", "1"],
      ["--arweave", "mainnet"],
      ["runs/", ...ARGS],
      [...ARGS, "--links", "links/"],
      ["runs/", "--gateways", "https://a.test"],
      [...ARGS, "--gateways", "http://a.test"],
      [...ARGS, "--gateways", "https://a.test/graphql"],
      [...ARGS, "--gateways", "https://a.test,https://a.test"],
      [...ARGS, "--gateways", ""],
    ];
    for (const args of refused) expect({ args, ok: parseCliArgs(args).ok }).toEqual({ args, ok: false });
  });

  test("the usage explains it", () => {
    expect(USAGE).toContain("--arweave <devnet|mainnet>");
    expect(USAGE).toContain("--gateways");
  });
});

interface Played {
  readonly guest: TestGuest;
  readonly replay: Replay;
}

async function players(): Promise<readonly [Played, Played]> {
  const a = await newGuest();
  const b = await newGuest();
  const ra = honestReplay(a.key, 90, 1, DAY, MAINNET_SALT);
  const rb = honestReplay(b.key, 30, 10, DAY, MAINNET_SALT);
  if (ra.score === rb.score) return players();
  return ra.score > rb.score ? [{ guest: a, replay: ra }, { guest: b, replay: rb }] : [{ guest: b, replay: rb }, { guest: a, replay: ra }];
}

// Built once at the production difficulty, as a browser would deposit them.
const deposit = async (content: Parameters<typeof buildDeposit>[0]): Promise<SignedItem> =>
  buildDeposit(content, { network: "mainnet", signer: await newSigner() });

describe("runCli --arweave", () => {
  let hosted: readonly Hosted[];
  let best: Played;
  let paid: Played;
  let bestId: string;
  let paidId: string;

  beforeAll(async () => {
    [best, paid] = await players();
    const bestItem = await deposit({ kind: "replay", replay: best.replay });
    const paidItem = await deposit({ kind: "replay", replay: paid.replay });
    const linkItem = await deposit({ kind: "link", link: await linkOf(paid.guest, WALLET, DAY, MAINNET_SALT) });
    bestId = bestItem.id;
    paidId = paidItem.id;
    hosted = [hostedOf(bestItem, inDay(20)), hostedOf(paidItem, inDay(10)), hostedOf(linkItem, inDay(30))];
  }, 60_000);

  const both = (items: readonly Hosted[] = hosted) => fakeNetwork(gateway(TURBO_GW, items), gateway(ARWEAVE_GW, [...items].reverse()));

  async function cli(args: readonly string[], fetch = both().fetch) {
    const parsed = parseCliArgs(args);
    if (!parsed.ok) throw new Error(parsed.error);
    const out = await runCli(parsed.value, games, { fetch });
    return { ...out, report: out.stdout === "" ? null : JSON.parse(out.stdout) };
  }

  test("settles the day from Arweave: the best run is a guest's, the pot pays the best linked one", async () => {
    const out = await cli(ARGS);

    expect(out.code).toBe(0);
    expect(out.report).toMatchObject({ day: DAY, network: "mainnet", game: "toy-taps" });
    expect(out.report.winner).toMatchObject({ id: bestId, player: best.guest.key, wallet: null });
    expect(out.report.payable).toMatchObject({ id: paidId, player: paid.guest.key, wallet: WALLET });
    expect(out.report.source).toMatchObject({ complete: true, rejected: [], disagreements: [] });
    expect(out.report.links.accepted).toHaveLength(1);
  });

  test("prints the same bytes on every run, whatever order the gateways list in", async () => {
    const first = await cli(ARGS);
    const again = await cli(ARGS);
    const swapped = await cli(ARGS, fakeNetwork(gateway(TURBO_GW, [...hosted].reverse()), gateway(ARWEAVE_GW, hosted)).fetch);
    expect(again.stdout).toBe(first.stdout);
    expect(swapped.stdout).toBe(first.stdout);
  });

  test("only reads: GraphQL queries and /raw downloads from the two gateways, nothing else", async () => {
    const net = both();
    await cli(ARGS, net.fetch);
    const reads = new RegExp(`^(POST (${TURBO_GW}|${ARWEAVE_GW})/graphql|GET (${TURBO_GW}|${ARWEAVE_GW})/raw/[A-Za-z0-9_-]{43})$`);
    expect(net.requests.length).toBeGreaterThan(0);
    for (const request of net.requests) expect(request).toMatch(reads);
  });

  test("exits 1 when a gateway did not list to the end, even with a payable run", async () => {
    const out = await cli(ARGS, fakeNetwork(gateway(TURBO_GW, [], { down: true }), gateway(ARWEAVE_GW, hosted)).fetch);
    expect(out.code).toBe(1);
    expect(out.report.payable).toMatchObject({ id: paidId, wallet: WALLET });
    expect(out.report.source.complete).toBe(false);
  });

  test("a format drift on both gateways leaves the day incomplete and names the run read by none (STORAGE-VERIFIER-03)", async () => {
    // Padded standard base64: still a string for GraphQL, no longer base64url for the parser.
    const drift = (node: Readonly<Record<string, unknown>>) =>
      node.id === paidId ? { ...node, signature: `${String(node.signature).replace(/-/g, "+").replace(/_/g, "/")}==` } : node;
    const out = await cli(ARGS, fakeNetwork(gateway(TURBO_GW, hosted, { drift }), gateway(ARWEAVE_GW, hosted, { drift })).fetch);

    expect(out.code).toBe(1);
    expect(out.report.payable).toBeNull();
    expect(out.report.source.complete).toBe(false);
    expect(out.report.source.rejected).toEqual([{ id: paidId, kind: "replay", reason: "unreadable", detail: `${ARWEAVE_GW} ${TURBO_GW}` }]);
  });

  test("a devnet run and its link, reposted by anyone under the mainnet tag, are not payable on mainnet", async () => {
    const devnet = saltOf("devnet");
    const guest = await newGuest();
    const run = await deposit({ kind: "replay", replay: honestReplay(guest.key, 90, 1, DAY, devnet) });
    const link = await deposit({ kind: "link", link: await linkOf(guest, WALLET, DAY, devnet) });
    const out = await cli(ARGS, both([hostedOf(run, inDay(10)), hostedOf(link, inDay(20))]).fetch);
    expect(out.report.payable).toBeNull();
    expect(out.report.ranking).toEqual([]);
    expect(out.report.links.accepted).toEqual([]);
  });

  test("exits 1 on a day without any run", async () => {
    const out = await cli(ARGS, both([]).fetch);
    expect(out.code).toBe(1);
    expect(out.report.winner).toBeNull();
  });

  test("exits 2 with the reason when settling throws, here a calendar that knows no game for the day", async () => {
    const parsed = parseCliArgs(ARGS);
    if (!parsed.ok) throw new Error(parsed.error);
    const broken = { registry, gameForDay: (): string => { throw new Error("no game scheduled for this day"); } };
    const out = await runCli(parsed.value, broken, { fetch: both().fetch });
    expect(out).toEqual({ code: 2, stdout: "", stderr: "no game scheduled for this day\n" });
  });

  test("prints the same bytes whatever the page sizes, the --gateways order or the items tagged for the day outside it (V7)", async () => {
    const late = await deposit({ kind: "replay", replay: honestReplay(testPlayer(901), 70, 1, DAY, MAINNET_SALT) });
    const pending = await deposit({ kind: "replay", replay: honestReplay(testPlayer(902), 70, 1, DAY, MAINNET_SALT) });
    const later = [...hosted, hostedOf(late, { height: 1_000_001, timestamp: CUTOFF + 60 }), hostedOf(pending, null)];
    const first = await cli(ARGS);
    const again = await cli(
      [...ARGS, "--gateways", `${ARWEAVE_GW},${TURBO_GW}`],
      fakeNetwork(gateway(TURBO_GW, later, { pageSize: 1 }), gateway(ARWEAVE_GW, [...later].reverse(), { pageSize: 2 })).fetch,
    );

    expect(again.stdout).toBe(first.stdout);
    expect(first.report.source.gateways[0]).not.toHaveProperty("pages");
    expect(first.report.blocked).toBeNull();
  });

  test("ranks a day the calendar pins to a retired engine with that engine, as the workflows run it", async () => {
    const toy = toyGame as GameDefinition<unknown>;
    const bumped: GameDefinition<unknown> = { ...toy, version: toy.version + 1 };
    const pinned = gamesFromModule({ games: [bumped], engines: [toy], calendar: [{ day: DAY, game: toy.id, engine: engineId(toy) }] });
    if (!pinned.ok) throw new Error(pinned.error);
    const parsed = parseCliArgs(ARGS);
    if (!parsed.ok) throw new Error(parsed.error);

    const out = await runCli(parsed.value, pinned.value, { fetch: both().fetch });

    expect(out.stderr).toBe("");
    expect(out.code).toBe(0);
    expect(JSON.parse(out.stdout).payable).toMatchObject({ id: paidId, wallet: WALLET });
  });

  test("main reads with the fetch it is given", async () => {
    const out = await main(ARGS, () => Promise.resolve(toyGamesModule), both().fetch);
    expect(out.code).toBe(0);
    expect(JSON.parse(out.stdout).payable.wallet).toBe(WALLET);
  });
});

// Free deposits with the four tags of the listing filter and nothing else, in the blocks of the day.
const junk = (count: number): Hosted[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `junk${i}`.padEnd(43, "x"),
    signature: "c2ln",
    owner: "b3du",
    tags: dayFilter("mainnet", "replay", DAY).map((f) => ({ name: f.name, value: f.values[0]! })),
    size: 3,
    data: null,
    block: inDay(1 + (i % 500)),
  }));

describe("runCli --arweave on a saturated day (V1, WF-01)", () => {
  const SATURATED_DIGEST = toHex(sha256(utf8(`baton/saturated/v1|mainnet|${DAY}`)));
  let honest: Hosted;

  beforeAll(async () => {
    const guest = await newGuest();
    honest = hostedOf(await deposit({ kind: "replay", replay: honestReplay(guest.key, 90, 1, DAY, MAINNET_SALT) }), inDay(700));
  }, 60_000);

  async function cli(args: readonly string[], flooded: string) {
    const flood = junk(SATURATION_ITEMS);
    const net = fakeNetwork(...[TURBO_GW, ARWEAVE_GW].map((g) => gateway(g, g === flooded ? [honest, ...flood] : [honest])));
    const parsed = parseCliArgs(args);
    if (!parsed.ok) throw new Error(parsed.error);
    const out = await runCli(parsed.value, games, { fetch: net.fetch });
    return { ...out, report: JSON.parse(out.stdout), raw: net.requests.filter((r) => r.startsWith("GET ")) };
  }

  test("publishes blocked: saturated under a fixed digest, pays nobody, reads no run and exits 0", async () => {
    const out = await cli(ARGS, TURBO_GW);

    expect(out.code).toBe(0);
    expect(out.report).toMatchObject({ day: DAY, network: "mainnet", game: "toy-taps", blocked: "saturated", winner: null, payable: null, complete: false });
    expect(out.report.digest).toBe(SATURATED_DIGEST);
    expect(out.report.source).toEqual({ complete: false, saturated: true, gateways: [], rejected: [], disagreements: [], contested: [] });
    expect(out.raw).toEqual([]);
    expect(out.stderr).toContain(`saturated: ${TURBO_GW} replay`);
  });

  test("the report does not depend on the gateway that saturated nor on the --gateways order", async () => {
    const first = await cli(ARGS, TURBO_GW);
    const other = await cli([...ARGS, "--gateways", `${ARWEAVE_GW},${TURBO_GW}`], ARWEAVE_GW);
    expect(other.stdout).toBe(first.stdout);
  });
});
