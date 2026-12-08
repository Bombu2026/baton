import { join } from "node:path";
import { addressFromBase58, addressToBase58, associatedTokenAddress, PROGRAM_IDS } from "@baton/chain";
import { bun, exec, get, lastSignature, parsed, sol, spl, text, type Ctx } from "./proc";
import { payCli, probePay, readTransactions, settleDay, snapshot, type CliRun, type SettledDay, type Tx } from "./day";

// The scenarios of the rehearsal, a to j. Each one returns its verdict and its proof: the
// statuses printed by the real command lines, balances before and after, State as read.

export type Outcome = { readonly id: string; readonly title: string; readonly pass: boolean; readonly proof: string; readonly txs: readonly Tx[] };

const MINT = "8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ";
const PROGRAM = "BiQHRvzP5HTEdTaCkcKSYZTYppgVoerjn5PDEWhvmnvo";
const POT = "AzAi7oP8tnC1Yi3WKDk4XRb3HMttkjYEPh7tAQsmELSB";
const LATE_DONATION = "234.5";
// The rent-exempt minimum of a 0-byte account, in SOL: what an attacker sends to the winner's ATA.
const EMPTY_RENT_SOL = "0.00089088";

const resultKey = (ctx: Ctx): string => join(ctx.keys, "result.json");
const failureOf = (probe: unknown): string => text(probe, "failure");

export async function tooLate(ctx: Ctx, winner: string): Promise<Outcome> {
  const before = await snapshot(ctx);
  const day = before.today - 2n;
  const settled = await settleDay(ctx, day, `late-${day}`, null);
  const cli = await payCli(ctx, settled, resultKey(ctx));
  const probe = await probePay(ctx, day, resultKey(ctx), winner);
  const after = await snapshot(ctx);
  const pass = cli.code === 0 && cli.status === "too-late" && failureOf(probe).startsWith("TooLate (15)") && after.pot === before.pot && after.stateOk === before.stateOk;
  const proof = `J=${day}: pay.ts ${cli.status} (exit ${cli.code}, aucune tx); envoi direct ${text(probe, "signature").slice(0, 8)}… → ${failureOf(probe)}; cagnotte ${before.pot}→${after.pot}`;
  return { id: "a", title: "fenêtre passée", pass, proof, txs: [{ label: "a: direct pay, late day", signature: text(probe, "signature") }] };
}

export async function noWinner(ctx: Ctx): Promise<Outcome> {
  const before = await snapshot(ctx);
  const day = before.today - 1n;
  const settled = await settleDay(ctx, day, `empty-${day}`, null);
  const cli = await payCli(ctx, settled, resultKey(ctx));
  const after = await snapshot(ctx);
  const unchanged = after.stateTotal === before.stateTotal && after.pot === before.pot && after.resultLamports === before.resultLamports;
  const pass = settled.verifierCode === 1 && settled.payable === "" && cli.code === 0 && cli.status === "no-winner" && unchanged;
  const proof = `J=${day}: vérificateur exit ${settled.verifierCode}, payable null; pay.ts ${cli.status}; tx sur State ${before.stateTotal}→${after.stateTotal}; clé résultat ${before.resultLamports}→${after.resultLamports} lamports`;
  return { id: "b", title: "aucune partie", pass, proof, txs: [] };
}

export async function lateDonationPaid(ctx: Ctx, winner: string): Promise<{ readonly outcome: Outcome; readonly settled: SettledDay }> {
  const first = await snapshot(ctx, winner);
  const day = first.today - 1n;
  const settled = await settleDay(ctx, day, `paid-${day}`, winner);
  const donation = await spl(ctx, "transfer", MINT, LATE_DONATION, POT, "--fund-recipient", "--owner", join(ctx.keys, "deployer.json"), "--fee-payer", join(ctx.keys, "deployer.json"));
  const before = await snapshot(ctx, winner);
  const cli = await payCli(ctx, settled, resultKey(ctx));
  const after = await snapshot(ctx, winner);
  const signature = text(cli.out, "signature");
  const txs = [
    { label: "c: late donation", signature: lastSignature(donation.stdout) },
    { label: "c: pay", signature },
  ];
  const [read] = await readTransactions(ctx, [{ label: "c: pay", signature }]);
  const memo = text(read, "memos.0");
  const pass =
    settled.verifierCode === 0 &&
    settled.payable === winner &&
    donation.code === 0 &&
    before.pot === first.pot + 234_500_000n &&
    cli.status === "paid" &&
    text(cli.out, "amount") === before.pot.toString() &&
    after.pot === 0n &&
    after.winner === before.pot &&
    after.lastPaidDay === day.toString() &&
    memo === settled.expectedMemo;
  const proof = [
    `J=${day}: vérificateur exit ${settled.verifierCode}, payable=${settled.payable.slice(0, 8)}…`,
    `don tardif ${LATE_DONATION} → cagnotte ${first.pot}→${before.pot}`,
    `pay.ts ${cli.status} ${signature.slice(0, 8)}… amount=${text(cli.out, "amount")}`,
    `gagnant ${before.winner ?? "absent"}→${after.winner}, cagnotte →${after.pot}, last_paid_day=${after.lastPaidDay}`,
    `mémo on-chain = attendu: ${memo === settled.expectedMemo} (${text(read, "memoLogs.0").replace("Program log: ", "").slice(0, 16)}…)`,
  ].join("; ");
  return { outcome: { id: "c", title: "gagnant payé, don tardif compris", pass, proof, txs }, settled };
}

// A third party sends SOL to the winner's ATA before the pay: the address then holds a System
// account with no data. CreateIdempotent must turn it into the ATA and the pay must go through.
export async function prefundedAta(ctx: Ctx, winner: string): Promise<Outcome> {
  const ata = addressToBase58(associatedTokenAddress(addressFromBase58(winner), addressFromBase58(MINT)).address);
  const deployer = join(ctx.keys, "deployer.json");
  const ownerOf = async (): Promise<string> => text(parsed((await sol(ctx, "account", ata, "--output", "json")).stdout), "account.owner");
  const funded = await sol(ctx, "transfer", ata, EMPTY_RENT_SOL, "--allow-unfunded-recipient", "--from", deployer, "--fee-payer", deployer);
  const ownerBefore = await ownerOf();
  const before = await snapshot(ctx, winner);
  const settled = await settleDay(ctx, before.today - 1n, `prefunded-${before.today - 1n}`, winner);
  const cli = await payCli(ctx, settled, resultKey(ctx));
  const after = await snapshot(ctx, winner);
  const ownerAfter = await ownerOf();
  const pass =
    funded.code === 0 &&
    ownerBefore === addressToBase58(PROGRAM_IDS.systemProgram) &&
    cli.code === 0 &&
    cli.status === "paid" &&
    after.winner === before.pot &&
    after.pot === 0n &&
    after.lastPaidDay === settled.day.toString() &&
    ownerAfter === addressToBase58(PROGRAM_IDS.token2022Program);
  const proof = [
    `J=${settled.day}: ${EMPTY_RENT_SOL} SOL vers l'ATA ${ata.slice(0, 8)}… (exit ${funded.code}), owner ${ownerBefore.slice(0, 8)}…`,
    `pay.ts ${cli.status} (exit ${cli.code}) ${text(cli.out, "signature").slice(0, 8) || text(cli.out, "detail").slice(0, 80)}…`,
    `gagnant ${before.winner ?? "absent"}→${after.winner}, cagnotte →${after.pot}, owner ${ownerAfter.slice(0, 8)}…`,
  ].join("; ");
  const txs = [
    { label: "i: SOL to the winner's ATA", signature: lastSignature(funded.stdout) },
    { label: "i: pay", signature: text(cli.out, "signature") },
  ];
  return { id: "i", title: "ATA du gagnant pré-financée en SOL", pass, proof, txs };
}

type Refusal = { readonly what: string; readonly address: string; readonly settled: SettledDay; readonly cli: CliRun };

async function payTo(ctx: Ctx, day: bigint, what: string, address: string): Promise<Refusal> {
  const settled = await settleDay(ctx, day, `${what}-${day}`, address);
  return { what, address, settled, cli: await payCli(ctx, settled, resultKey(ctx)) };
}

// CHAIN-02: the mint, then the program, pasted as the winner's wallet. Both addresses are on the
// curve, so the verifier names them payable. pay.ts must refuse them before signing anything.
export async function notAWallet(ctx: Ctx): Promise<Outcome> {
  const before = await snapshot(ctx);
  const day = before.today - 1n;
  const refusals = [await payTo(ctx, day, "mint", MINT), await payTo(ctx, day, "program", PROGRAM)];
  const after = await snapshot(ctx);
  const unchanged = after.stateTotal === before.stateTotal && after.pot === before.pot && after.resultLamports === before.resultLamports;
  const refused = (r: Refusal): boolean =>
    r.settled.verifierCode === 0 && r.settled.payable === r.address && r.cli.code === 1 && r.cli.status === "invalid-winner";
  const pass = unchanged && refusals.every(refused);
  const said = (r: Refusal): string => `${r.what} payable=${r.settled.payable.slice(0, 8)}… → pay.ts ${r.cli.status} (exit ${r.cli.code}): ${text(r.cli.out, "detail").slice(0, 70)}`;
  const proof = `J=${day}: ${refusals.map(said).join("; ")}; tx sur State ${before.stateTotal}→${after.stateTotal}; cagnotte ${before.pot}→${after.pot}`;
  return { id: "j", title: "mint ou programme collé comme wallet", pass, proof, txs: [] };
}

export async function alreadyPaid(ctx: Ctx, settled: SettledDay): Promise<Outcome> {
  const before = await snapshot(ctx);
  const cli = await payCli(ctx, settled, resultKey(ctx));
  const after = await snapshot(ctx);
  const pass = cli.code === 0 && cli.status === "already-paid" && after.stateTotal === before.stateTotal && after.resultLamports === before.resultLamports;
  const proof = `pay.ts ${cli.status} (exit ${cli.code}); tx sur State ${before.stateTotal}→${after.stateTotal}; last_paid_day=${after.lastPaidDay}`;
  return { id: "d", title: "relance du même jour", pass, proof, txs: [] };
}

// Same prices: both runs may sign the same bytes, hence one signature. Distinct prices force two
// distinct transactions: the program and State must still let only one through.
export async function concurrentPays(ctx: Ctx, winner: string, distinct: boolean): Promise<Outcome> {
  const before = await snapshot(ctx, winner);
  const day = before.today - 1n;
  const settled = await settleDay(ctx, day, `race-${distinct ? "distinct" : "same"}-${day}`, winner);
  const prices = distinct ? [["--price", "20000"], ["--price", "20001"]] : [[], []];
  const runs = await Promise.all(prices.map((price) => payCli(ctx, settled, resultKey(ctx), ...price)));
  const after = await snapshot(ctx, winner);
  // Every transaction of the race that reached State, the failed ones included.
  const signatures = after.stateSignatures.filter((s) => !before.stateSignatures.includes(s));
  const landed = after.stateOk - before.stateOk;
  const pass = landed === 1 && after.winner === before.pot && after.pot === 0n && after.lastPaidDay === day.toString() && runs.every((r) => r.code === 0);
  const kind = distinct ? "prix distincts" : "mêmes octets";
  const proof = `deux pay.ts simultanés, ${kind}: ${runs.map((r) => `${r.status} ${text(r.out, "signature").slice(0, 8) || "-"}`).join(" / ")}; tx réussies sur State +${landed} (échouées +${after.stateTotal - before.stateTotal - landed}); gagnant ${after.winner}`;
  const id = distinct ? "e2" : "e";
  return { id, title: `deux pay concurrents, ${kind}`, pass, proof, txs: signatures.map((signature) => ({ label: `${id}: concurrent pay`, signature })) };
}

async function rotateTo(ctx: Ctx, newKeyPath: string, newKey: string): Promise<{ readonly status: string; readonly signature: string; readonly detail: string }> {
  const rotate = (...args: readonly string[]) => bun(ctx, "scripts/chain/rotate.ts", ...args, "--cluster", "local");
  const hash = parsed((await rotate("blockhash", "--rpc", ctx.rpc)).stdout);
  const cold = parsed((await rotate("sign-cold", "--new-result", newKey, "--cold-key", join(ctx.keys, "cold.json"), "--blockhash", text(hash, "blockhash"))).stdout);
  const both = parsed((await rotate("sign-new", "--new-key", newKeyPath, "--tx", text(cold, "transaction"))).stdout);
  const sent = parsed((await rotate("send", "--tx", text(both, "transaction"), "--rpc", ctx.rpc)).stdout);
  return { status: text(sent, "status"), signature: text(sent, "signature"), detail: text(sent, "detail") };
}

export async function rotation(ctx: Ctx, winner: string): Promise<{ readonly outcome: Outcome; readonly settled: SettledDay }> {
  const newKeyPath = join(ctx.work, "keys", "new-result.json");
  await exec(ctx, ["mkdir", "-p", "-m", "700", join(ctx.work, "keys")]);
  const made = await exec(ctx, ["solana-keygen", "new", "--no-bip39-passphrase", "--silent", "--force", "--outfile", newKeyPath]);
  if (made.code !== 0) throw new Error("solana-keygen new failed");
  const newKey = (await exec(ctx, ["solana-keygen", "pubkey", newKeyPath])).stdout.trim();
  await sol(ctx, "airdrop", "2", newKey);
  const before = await snapshot(ctx, winner);
  const rotated = await rotateTo(ctx, newKeyPath, newKey);
  const mid = await snapshot(ctx, winner);
  const settled = await settleDay(ctx, before.today - 1n, `rotate-${before.today - 1n}`, winner);
  const oldCli = await payCli(ctx, settled, resultKey(ctx));
  const oldProbe = await probePay(ctx, settled.day, resultKey(ctx), winner);
  const newCli = await payCli(ctx, settled, newKeyPath);
  const after = await snapshot(ctx, winner);
  const pass =
    rotated.signature !== "" &&
    before.resultKey !== newKey &&
    mid.resultKey === newKey &&
    oldCli.status === "not-result-key" &&
    failureOf(oldProbe).startsWith("NotResultKey (2)") &&
    newCli.status === "paid" &&
    after.winner === mid.pot &&
    after.lastPaidDay === settled.day.toString();
  const proof = [
    `rotate ${rotated.status || rotated.detail} ${rotated.signature.slice(0, 8)}…: clé résultat ${before.resultKey.slice(0, 8)}…→${mid.resultKey.slice(0, 8)}…`,
    `ancienne clé: pay.ts ${oldCli.status}, envoi direct → ${failureOf(oldProbe)}`,
    `nouvelle clé: pay.ts ${newCli.status} ${text(newCli.out, "signature").slice(0, 8)}… gagnant →${after.winner}`,
  ].join("; ");
  const txs = [
    { label: "f: rotate", signature: rotated.signature },
    { label: "f: direct pay, old key", signature: text(oldProbe, "signature") },
    { label: "f: pay, new key", signature: text(newCli.out, "signature") },
  ];
  return { outcome: { id: "f", title: "rotation en deux signatures", pass, proof, txs }, settled };
}

export async function watchFinal(ctx: Ctx, settled: SettledDay, otherReport: string): Promise<Outcome> {
  const watch = (report: string) => bun(ctx, "scripts/chain/watch.ts", "--cluster", "local", "--rpc", ctx.rpc, "--day", settled.day.toString(), "--result", report);
  const good = await watch(settled.reportPath);
  const other = await watch(otherReport);
  const alerts = (ran: { readonly stdout: string }): string => {
    const list = get(parsed(ran.stdout), "alerts");
    return (Array.isArray(list) ? list.map((a: unknown) => text(a, "code")).join(",") : "") || "aucune";
  };
  const pass = good.code === 0 && other.code === 1 && alerts(other).includes("payment-mismatch");
  const proof = `rapport du gagnant payé: exit ${good.code}, ${text(parsed(good.stdout), "status")}, alertes ${alerts(good)}; rapport d'un autre gagnant: exit ${other.code}, alertes ${alerts(other)}`;
  return { id: "g", title: "watch sur l'état final", pass, proof, txs: [] };
}

// Devnet steps 8 and 14 (launch.md §7.5) on a throwaway program id: deploy with SIMD-0500
// active, then freeze. The genesis load of the other scenarios skips the loader's checks.
export async function deployAndFreeze(ctx: Ctx, so: string): Promise<Outcome> {
  const programKey = join(ctx.work, "keys", "probe-program.json");
  const deployer = join(ctx.keys, "deployer.json");
  await exec(ctx, ["solana-keygen", "new", "--no-bip39-passphrase", "--silent", "--force", "--outfile", programKey]);
  const programId = (await exec(ctx, ["solana-keygen", "pubkey", programKey])).stdout.trim();
  const deployed = await sol(ctx, "program", "deploy", so, "--program-id", programKey, "--upgrade-authority", deployer, "-k", deployer, "--output", "json");
  const frozen = await sol(ctx, "program", "set-upgrade-authority", programId, "--final", "--upgrade-authority", deployer, "-k", deployer, "--output", "json");
  const show = parsed((await sol(ctx, "program", "show", programId, "--output", "json")).stdout);
  const pass = deployed.code === 0 && frozen.code === 0 && text(show, "authority") === "none" && Number(get(show, "dataLen")) > 0;
  const proof = `deploy exit ${deployed.code}${deployed.code === 0 ? "" : ` (${deployed.stderr.trim().slice(0, 120)})`}; gel exit ${frozen.code}; program show authority=${text(show, "authority")} dataLen=${text(show, "dataLen")}`;
  const txs = [{ label: "h: deploy", signature: text(parsed(deployed.stdout), "signature") }];
  return { id: "h", title: "déploiement puis gel, SIMD-0500 actif", pass, proof, txs };
}
