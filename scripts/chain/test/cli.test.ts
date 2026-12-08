import { describe, expect, test } from "bun:test";
import { addressToBase58, type Signer } from "@baton/chain";
import { base58Encode } from "@baton/engine";
import { dayMain } from "../day";
import { initMain } from "../init";
import { createHistoryReader } from "../lib/history";
import { secretValues, settle, type CliDeps } from "../lib/cli";
import { loadSigner } from "../lib/key";
import { payMain } from "../pay";
import { rotateMain } from "../rotate";
import { watchMain } from "../watch";
import { FakeChain } from "./fake-chain";
import { DAY, newSecret, newSigner, recordingSleep, reportBytes, rpcOf, WINDOW_OPEN } from "./helpers";

// The entry points with injected effects. `--cluster local` uses the devnet constants; the fake
// chain holds the devnet program, and the State result key is a key made for the test.
async function setup() {
  const { clusterConfig } = await import("@baton/chain");
  const config = clusterConfig("devnet");
  const result = await newSigner();
  const winner = await newSigner();
  const chain = new FakeChain(config, { resultKey: result.address, potBalance: 42n }, WINDOW_OPEN + 300n);
  const wallet = addressToBase58(winner.address);
  const files = new Map<string, Uint8Array>([
    ["/tmp/result.json", reportBytes({ wallet })],
    ["/tmp/files.json", reportBytes({ wallet, files: true })],
  ]);
  const keys = new Map<string, Signer>([["/keys/result.json", result]]);
  const { sleep } = recordingSleep();
  const deps: CliDeps = {
    readFile: async (path) => {
      const bytes = files.get(path);
      if (bytes === undefined) throw new Error(`ENOENT ${path}`);
      return bytes;
    },
    loadKey: async (path) => {
      const key = keys.get(path);
      if (key === undefined) throw new Error(`ENOENT ${path}`);
      return key;
    },
    rpc: () => rpcOf(chain, sleep),
    history: () => createHistoryReader({ url: "http://127.0.0.1:8899", fetch: chain.fetch, sleep }),
    now: () => chain.now,
    sleep,
    pollIntervalMs: 0,
  };
  return { chain, deps, winner };
}

const json = (stdout: string) => JSON.parse(stdout) as Record<string, unknown>;

describe("pay.ts", () => {
  test("pays on a local cluster and prints status, signature, amount and winner", async () => {
    const { chain, deps, winner } = await setup();
    const out = await payMain(["--cluster", "local", "--day", String(DAY), "--result", "/tmp/result.json", "--key", "/keys/result.json"], deps);
    expect(out.code).toBe(0);
    expect(json(out.stdout)).toMatchObject({ status: "paid", amount: "42", winner: addressToBase58(winner.address), signature: chain.landed[0]!.signature });
  });

  test("--plan reads without a key", async () => {
    const { deps } = await setup();
    const out = await payMain(["--plan", "--cluster", "local", "--day", String(DAY), "--result", "/tmp/result.json"], deps);
    expect([out.code, json(out.stdout).status]).toEqual([0, "ready"]);
  });

  test("usage errors exit 2 and print nothing on stdout", async () => {
    const { deps } = await setup();
    const cases = [
      ["--cluster", "local", "--result", "/tmp/result.json", "--key", "/keys/result.json"],
      ["--cluster", "local", "--day", "x", "--result", "/tmp/result.json", "--key", "/keys/result.json"],
      ["--cluster", "local", "--day", "1", "--key", "/keys/result.json"],
      ["--cluster", "local", "--day", "1", "--result", "/tmp/result.json"],
      ["--cluster", "local", "--day", "1", "--result", "/tmp/result.json", "--plan", "--dry-run"],
      ["--cluster", "local", "--rpc", "https://api.devnet.solana.com", "--day", "1", "--result", "/tmp/result.json", "--plan"],
      ["--cluster", "mainnet", "--day", "1", "--result", "/tmp/result.json", "--plan"],
      ["--cluster", "local", "--day", "1", "--result", "/tmp/result.json", "--plan", "--price", "1.5"],
    ];
    for (const argv of cases) {
      const out = await payMain(argv, deps);
      expect([argv.join(" "), out.code, out.stdout]).toEqual([argv.join(" "), 2, ""]);
    }
  });

  test("an unreadable verifier report is a usage error", async () => {
    const { deps } = await setup();
    const out = await payMain(["--plan", "--cluster", "local", "--day", "1", "--result", "/nowhere.json"], deps);
    expect([out.code, out.stderr.split("\n")[0]]).toEqual([2, "cannot read the verifier report /nowhere.json"]);
  });

  test("--allow-file-report: refused on mainnet, required on devnet for a --links report", async () => {
    const { deps } = await setup();
    const plan = ["--plan", "--day", String(DAY), "--result", "/tmp/files.json"];
    const mainnet = await payMain(["--cluster", "mainnet", "--allow-file-report", ...plan], deps);
    const devnet = await payMain(["--cluster", "devnet", ...plan], deps);
    const allowed = await payMain(["--cluster", "devnet", "--allow-file-report", ...plan], deps);
    expect([mainnet.code, mainnet.stdout]).toEqual([2, ""]);
    expect(mainnet.stderr.split("\n")[0]).toContain("--allow-file-report");
    expect([devnet.code, json(devnet.stdout).status]).toEqual([1, "report-mismatch"]);
    expect([allowed.code, json(allowed.stdout).status]).toEqual([0, "ready"]);
  });

  test("a malformed verifier report is a usage error", async () => {
    const { deps } = await setup();
    const bad = { ...deps, readFile: async () => new TextEncoder().encode("{}") };
    const out = await payMain(["--plan", "--cluster", "local", "--day", "1", "--result", "/tmp/result.json"], bad);
    expect(out.code).toBe(2);
  });
});

describe("key values never reach the output (CHAIN-03)", () => {
  test("a key given as a value is not printed by pay or init, on stdout or stderr, even in error", async () => {
    const { deps } = await setup();
    const secret = base58Encode(await newSecret());
    const real: CliDeps = { ...deps, loadKey: (path) => loadSigner(path) };
    const runs = [
      () => ["--cluster", "local", "--day", String(DAY), "--result", "/tmp/result.json", "--key", secret],
      () => ["--cluster", "local", "--day", "--key", secret, "--result", "/tmp/result.json"],
    ].map((argv) => settle(() => payMain(argv(), real), secretValues(argv())));
    const init = ["--cluster", "local", "--payer", secret];
    for (const out of [...(await Promise.all(runs)), await settle(() => initMain(init, real), secretValues(init))]) {
      expect(out.code).not.toBe(0);
      expect(out.stdout + out.stderr).not.toContain(secret);
    }
  });

  test("settle hides a secret in its raw and JSON-escaped forms", async () => {
    const secret = 'C:\\keys\\"result".json';
    const out = await settle(async () => {
      throw new Error(`cannot open ${secret}`);
    }, secretValues(["--key", secret]));
    expect(out.code).toBe(1);
    expect(out.stdout + out.stderr).not.toContain(secret);
    expect(out.stdout).not.toContain(JSON.stringify(secret).slice(1, -1));
    expect(JSON.parse(out.stdout)).toMatchObject({ status: "error" });
  });

  test("secretValues takes the word after each key option, as typed", () => {
    expect(secretValues(["--day", "--key", "a", "--payer", "b", "--cold-key", "c", "--new-key", "d", "--rpc", "e"])).toEqual(["a", "b", "c", "d"]);
    expect(secretValues(["--key"])).toEqual([]);
  });
});

describe("watch.ts, init.ts, rotate.ts, day.ts", () => {
  test("watch without a report checks the State and the key balance", async () => {
    const { deps } = await setup();
    const out = await watchMain(["--cluster", "local", "--day", String(DAY)], deps);
    expect(json(out.stdout)).toMatchObject({ status: "alert" });
    expect((json(out.stdout).alerts as { code: string }[]).map((a) => a.code)).toEqual(["low-balance"]);
    expect(out.code).toBe(1);
  });

  test("init says already-initialized on an initialized State", async () => {
    const { deps } = await setup();
    const keyed = { ...deps, loadKey: async () => newSigner() };
    const out = await initMain(["--cluster", "local", "--payer", "/keys/deployer.json"], keyed);
    expect([out.code, json(out.stdout).status]).toEqual([0, "already-initialized"]);
  });

  test("rotate needs a known step", async () => {
    const { deps } = await setup();
    expect((await rotateMain(["spin", "--cluster", "local"], deps)).code).toBe(2);
    expect((await rotateMain([], deps)).code).toBe(2);
  });

  test("rotate blockhash prints a blockhash and its last valid height", async () => {
    const { deps } = await setup();
    const out = await rotateMain(["blockhash", "--cluster", "local"], deps);
    expect(out.code).toBe(0);
    expect(Object.keys(json(out.stdout)).sort()).toEqual(["blockhash", "lastValidBlockHeight", "step"]);
  });

  test("rotate sign-cold refuses a key that is not the engraved cold key, offline", async () => {
    const { chain, deps } = await setup();
    const { clusterConfig } = await import("@baton/chain");
    const config = clusterConfig("devnet");
    const cold = await newSigner();
    const next = await newSigner();
    // The devnet cold key is engraved and nobody holds it here: the full flow is in admin.test.ts.
    const keyed: CliDeps = { ...deps, loadKey: async (path) => (path === "/keys/cold.json" ? cold : next) };
    const blockhash = json((await rotateMain(["blockhash", "--cluster", "local"], keyed)).stdout).blockhash as string;
    const refused = await rotateMain(
      ["sign-cold", "--cluster", "local", "--new-result", addressToBase58(next.address), "--cold-key", "/keys/cold.json", "--blockhash", blockhash],
      keyed,
    );
    expect([refused.code, json(refused.stdout).status]).toEqual([1, "refused"]);
    expect(String(json(refused.stdout).detail)).toContain(addressToBase58(config.coldKey));
    expect(chain.count("sendTransaction")).toBe(0);
  });

  test("rotate steps check their arguments", async () => {
    const { deps } = await setup();
    const cases = [
      ["sign-cold", "--cluster", "local", "--cold-key", "k", "--blockhash", "h"],
      ["sign-cold", "--cluster", "local", "--new-result", "0OIl", "--cold-key", "k", "--blockhash", "h"],
      ["sign-cold", "--cluster", "local", "--new-result", "4dDydmEYZKiBHEZSjCZ7PWXux15TFW9TXoEiAuXQjaBV", "--cold-key", "k", "--blockhash", "h", "--fee-payer", "anyone"],
      ["sign-new", "--cluster", "local", "--tx", "AAAA"],
      ["send", "--cluster", "local"],
      ["blockhash", "--cluster", "nowhere"],
    ];
    for (const argv of cases) expect([argv.join(" "), (await rotateMain(argv, deps)).code]).toEqual([argv.join(" "), 2]);
  });

  test("rotate sign-new and send refuse a transaction that is not a rotation", async () => {
    const { deps } = await setup();
    const signNewOut = await rotateMain(["sign-new", "--cluster", "local", "--new-key", "/keys/result.json", "--tx", "AAAA"], deps);
    const sendOut = await rotateMain(["send", "--cluster", "local", "--tx", "AAAA"], deps);
    expect([signNewOut.code, json(signNewOut.stdout).status]).toEqual([1, "refused"]);
    expect([sendOut.code, json(sendOut.stdout).status]).toEqual([1, "invalid"]);
  });

  test("day.ts prints the payable or the closed day, or checks an override", async () => {
    const { deps } = await setup();
    expect((await dayMain(["payable"], deps)).stdout).toBe(`${DAY}\n`);
    expect((await dayMain(["closed"], deps)).stdout).toBe(`${DAY}\n`);
    expect((await dayMain(["payable", "--day", "123"], deps)).stdout).toBe("123\n");
    expect((await dayMain(["payable", "--day", ""], deps)).stdout).toBe(`${DAY}\n`);
    expect((await dayMain(["payable", "--day", "1; rm -rf /"], deps)).code).toBe(2);
    expect((await dayMain(["tomorrow"], deps)).code).toBe(2);
  });
});

describe("entry points as processes", () => {
  const run = (args: readonly string[]) => {
    const proc = Bun.spawnSync(["bun", ...args], { cwd: `${import.meta.dir}/../../..`, stdout: "pipe", stderr: "pipe" });
    return { code: proc.exitCode, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() };
  };

  test("day.ts prints the day on stdout and exits 0", () => {
    expect(run(["scripts/chain/day.ts", "closed", "--day", "20794"])).toEqual({ code: 0, stdout: "20794\n", stderr: "" });
  });

  test("pay.ts refuses mainnet while abi.json holds placeholder keys, exit 2, nothing on stdout", () => {
    const out = run(["scripts/chain/pay.ts", "--plan", "--cluster", "mainnet", "--day", "1", "--result", "x.json"]);
    expect([out.code, out.stdout]).toEqual([2, ""]);
    expect(out.stderr).toContain("placeholder keys");
  });

  test("a key value in place of a path never reaches stdout or stderr: init, pay, rotate", async () => {
    const secret = base58Encode(await newSecret());
    const outs = [
      run(["scripts/chain/init.ts", "--cluster", "local", "--payer", secret]),
      run(["scripts/chain/pay.ts", "--cluster", "local", "--day", "--key", secret, "--result", "x.json"]),
      run(["scripts/chain/rotate.ts", "sign-cold", "--cluster", "local", "--blockhash", "--cold-key", secret]),
      run(["scripts/chain/rotate.ts", "sign-new", "--cluster", "local", "--tx", "AAAA", "--new-key", secret]),
    ];
    for (const out of outs) {
      expect(out.code).not.toBe(0);
      expect(out.stdout + out.stderr).not.toContain(secret);
    }
  });

  test("a key file that does not hold a key ends in exit 1 with a code and no byte of it", () => {
    const out = run(["scripts/chain/init.ts", "--cluster", "local", "--payer", "package.json"]);
    expect(out.code).toBe(1);
    expect(JSON.parse(out.stdout)).toEqual({ status: "error", detail: "KeypairError: keypair rejected: invalid-byte" });
  });
});
