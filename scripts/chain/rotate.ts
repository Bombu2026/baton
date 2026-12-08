// Replaces the result key. Two offline signatures, base64 in between, then a separate send.
//   bun scripts/chain/rotate.ts blockhash --cluster C                                   (online)
//   bun scripts/chain/rotate.ts sign-cold --cluster C --new-result ADDRESS --cold-key FILE --blockhash HASH
//                                         [--fee-payer newResultKey|coldKey]             (offline)
//   bun scripts/chain/rotate.ts sign-new --cluster C --new-key FILE --tx BASE64         (offline)
//   bun scripts/chain/rotate.ts send --cluster C --tx BASE64 [--rpc URL]                (online)
// The blockhash lives about a minute: the four steps must follow each other quickly.
import { parseArgs } from "./lib/args";
import { defaultCliDeps, printed, runEntry, secretValues, sendDepsOf, usage, type CliDeps, type CliResult } from "./lib/cli";
import { resolveCluster, type ResolvedCluster } from "./lib/cluster";
import { parseWinner } from "./lib/report";
import { rotateBlockhash, sendRotate, signCold, signNew } from "./lib/rotate";

export const ROTATE_USAGE = [
  "usage: bun scripts/chain/rotate.ts blockhash --cluster C [--rpc URL]",
  "       bun scripts/chain/rotate.ts sign-cold --cluster C --new-result ADDRESS --cold-key FILE --blockhash HASH [--fee-payer newResultKey|coldKey]",
  "       bun scripts/chain/rotate.ts sign-new --cluster C --new-key FILE --tx BASE64",
  "       bun scripts/chain/rotate.ts send --cluster C --tx BASE64 [--rpc URL]",
  "  The cold key signs first; the new result key checks the message, then completes it.",
].join("\n");

const SPEC = {
  values: ["--cluster", "--rpc", "--new-result", "--cold-key", "--blockhash", "--fee-payer", "--new-key", "--tx"],
  positionals: 1,
} as const;

type Step = (values: ReadonlyMap<string, string>, cluster: ResolvedCluster, deps: CliDeps) => Promise<CliResult>;

const required = (values: ReadonlyMap<string, string>, ...names: readonly string[]): string | null =>
  names.find((n) => values.get(n) === undefined) ?? null;

const STEPS: Readonly<Record<string, Step>> = {
  async blockhash(_values, cluster, deps) {
    const latest = await rotateBlockhash(deps.rpc(cluster.rpcUrl));
    return printed(0, { step: "blockhash", ...latest });
  },
  async "sign-cold"(values, cluster, deps) {
    const missing = required(values, "--new-result", "--cold-key", "--blockhash");
    if (missing !== null) return usage(`sign-cold needs ${missing}`, ROTATE_USAGE);
    const next = parseWinner(values.get("--new-result")!);
    if (!next.ok) return usage(`--new-result is not a wallet address: ${next.error}`, ROTATE_USAGE);
    const feePayer = values.get("--fee-payer") ?? "newResultKey";
    if (feePayer !== "newResultKey" && feePayer !== "coldKey") return usage("--fee-payer takes newResultKey or coldKey", ROTATE_USAGE);
    const cold = await deps.loadKey(values.get("--cold-key")!);
    const signed = await signCold({ config: cluster.config, newResultKey: next.value, cold, blockhash: values.get("--blockhash")!, feePayer });
    return signed.ok ? printed(0, { step: "sign-cold", transaction: signed.value }) : printed(1, { step: "sign-cold", status: "refused", detail: signed.error });
  },
  async "sign-new"(values, cluster, deps) {
    const missing = required(values, "--new-key", "--tx");
    if (missing !== null) return usage(`sign-new needs ${missing}`, ROTATE_USAGE);
    const next = await deps.loadKey(values.get("--new-key")!);
    const signed = await signNew({ config: cluster.config, transaction: values.get("--tx")!, next });
    return signed.ok ? printed(0, { step: "sign-new", transaction: signed.value }) : printed(1, { step: "sign-new", status: "refused", detail: signed.error });
  },
  async send(values, cluster, deps) {
    const tx = values.get("--tx");
    if (tx === undefined) return usage("send needs --tx", ROTATE_USAGE);
    const result = await sendRotate({ rpc: deps.rpc(cluster.rpcUrl), ...sendDepsOf(deps) }, { cluster: cluster.name, config: cluster.config, transaction: tx });
    return printed(result.code, { step: "send", ...result.output });
  },
};

export async function rotateMain(argv: readonly string[], deps: CliDeps): Promise<CliResult> {
  const args = parseArgs(argv, SPEC);
  if (!args.ok) return usage(args.error, ROTATE_USAGE);
  const name = args.value.positionals[0];
  const step = name === undefined || !Object.hasOwn(STEPS, name) ? undefined : STEPS[name];
  if (step === undefined) return usage("give a step: blockhash, sign-cold, sign-new or send", ROTATE_USAGE);
  const cluster = resolveCluster(args.value.values.get("--cluster"), args.value.values.get("--rpc"));
  if (!cluster.ok) return usage(cluster.error, ROTATE_USAGE);
  return step(args.value.values, cluster.value, deps);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  await runEntry(() => rotateMain(argv, defaultCliDeps()), secretValues(argv));
}
