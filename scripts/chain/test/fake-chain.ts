import {
  addressEquals,
  addressToBase58,
  associatedTokenAddress,
  base64Decode,
  base64Encode,
  deserializeTransaction,
  PROGRAM_IDS,
  serializeTransaction,
  transactionId,
  u64le,
  verifyTransactionSignatures,
  type Address,
  type ClusterConfig,
  type FetchLike,
  type HttpResponse,
  type Transaction,
} from "@baton/chain";
import { base58Encode, concatBytes, sha256, utf8 } from "@baton/engine";
import { payoutWindow } from "../lib/window";

// A JSON-RPC node in memory for one cluster. It applies the rules of baton_pot (abi.json and
// logic.rs) to the transactions it receives, so the scripts run through the real RPC client,
// the real transaction builder and the real send loop. Test double only.

export type TokenBalance = { readonly owner: Address; readonly amount: bigint };
export type Ledger = {
  readonly initialized: boolean;
  readonly lastPaidDay: bigint;
  readonly resultKey: Address;
  readonly potBalance: bigint;
  readonly tokens: ReadonlyMap<string, TokenBalance>;
  readonly lamports: ReadonlyMap<string, bigint>;
};
export type Fault = { readonly method: string; readonly status: number; readonly retryAfter?: string };
/** Any other account the chain holds: a mint, a program, a data account. */
export type RawAccount = { readonly owner: Address; readonly executable: boolean; readonly data: Uint8Array; readonly lamports: bigint };
type Landed = { readonly signature: string; readonly bytes: Uint8Array; readonly slot: number; readonly blockTime: bigint; readonly keys: readonly string[] };
type Exec = { readonly err: unknown; readonly ledger: Ledger; readonly units: number };

const UNITS = { computeBudget: 150, createAta: 4_000, existingAta: 1_500, pay: 29_000, init: 3_000, rotate: 2_500 } as const;
const BLOCKHASH_VALIDITY = 150;
const TOKEN_ACCOUNT_BYTES = 170;
const PREFLIGHT_FAILURE = -32002;
const ixError = (index: number, detail: unknown): unknown => ({ InstructionError: [index, detail] });
const custom = (index: number, code: number): unknown => ixError(index, { Custom: code });

function tokenData(mint: Address, owner: Address, amount: bigint): Uint8Array {
  const data = new Uint8Array(TOKEN_ACCOUNT_BYTES);
  data.set(mint, 0);
  data.set(owner, 32);
  data.set(u64le(amount), 64);
  data[108] = 1;
  data[165] = 2;
  data[166] = 7;
  return data;
}

function readU64(data: Uint8Array, offset: number): bigint {
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(offset, true);
}

export class FakeChain {
  ledger: Ledger;
  now: bigint;
  height = 1_000;
  heightStep = 1;
  dropTransactions = 0;
  /** A lagging RPC node: transactions land, their statuses read null. */
  hideStatuses = false;
  readonly accounts = new Map<string, RawAccount>();
  readonly faults: Fault[] = [];
  readonly calls: string[] = [];
  readonly landed: Landed[] = [];
  onHeight: ((height: number) => void | Promise<void>) | null = null;
  private readonly blockhashes = new Map<string, number>();
  private readonly dropped = new Set<string>();
  private blockhashCount = 0;

  constructor(
    readonly config: ClusterConfig,
    ledger: Partial<Ledger> & Pick<Ledger, "resultKey">,
    now: bigint,
  ) {
    this.ledger = { initialized: true, lastPaidDay: 0n, potBalance: 0n, tokens: new Map(), lamports: new Map(), ...ledger };
    this.now = now;
  }

  readonly fetch: FetchLike = async (_url, init) => {
    const body = JSON.parse(init.body) as { id: number; method: string; params: unknown[] };
    this.calls.push(body.method);
    const faultIndex = this.faults.findIndex((f) => f.method === body.method);
    if (faultIndex >= 0) {
      const [fault] = this.faults.splice(faultIndex, 1);
      const headers: Record<string, string> = fault!.retryAfter === undefined ? {} : { "retry-after": fault!.retryAfter };
      return reply(fault!.status, { jsonrpc: "2.0", id: body.id, error: { code: fault!.status, message: "Too many requests" } }, headers);
    }
    const outcome = await this.handle(body.method, body.params);
    const payload = "error" in outcome ? { error: outcome.error } : { result: outcome.result };
    return reply(200, { jsonrpc: "2.0", id: body.id, ...payload });
  };

  count(method: string): number {
    return this.calls.filter((m) => m === method).length;
  }

  tokenBalance(address: Address): bigint | undefined {
    return this.ledger.tokens.get(addressToBase58(address))?.amount;
  }

  // Lands a transaction as if another process had sent it, after the same checks.
  async land(tx: Transaction): Promise<unknown> {
    const run = await this.execute(tx);
    if (run.err === null) this.commit(tx, run.ledger);
    return run.err;
  }

  private commit(tx: Transaction, ledger: Ledger): void {
    this.ledger = ledger;
    const keys = tx.message.accountKeys.map(addressToBase58);
    this.landed.unshift({ signature: transactionId(tx), bytes: serializeTransaction(tx), slot: this.height, blockTime: this.now, keys });
  }

  private async handle(method: string, params: readonly unknown[]): Promise<{ result: unknown } | { error: unknown }> {
    const context = { slot: this.height };
    switch (method) {
      case "getLatestBlockhash": {
        const blockhash = base58Encode(sha256(utf8(`blockhash-${this.blockhashCount++}`)));
        this.blockhashes.set(blockhash, this.height + BLOCKHASH_VALIDITY);
        return { result: { context, value: { blockhash, lastValidBlockHeight: this.height + BLOCKHASH_VALIDITY } } };
      }
      case "getBlockHeight":
        this.height += this.heightStep;
        await this.onHeight?.(this.height);
        return { result: this.height };
      case "getAccountInfo":
        return { result: { context, value: this.accountJson(String(params[0]), this.ledger) } };
      case "simulateTransaction":
        return this.simulate(String(params[0]), params[1]);
      case "sendTransaction":
        return this.send(String(params[0]));
      case "getSignatureStatuses": {
        const signatures = params[0] as string[];
        const value = signatures.map((s) => {
          const tx = this.landed.find((l) => l.signature === s);
          return tx === undefined || this.hideStatuses ? null : { slot: tx.slot, confirmations: null, err: null, confirmationStatus: "confirmed" };
        });
        return { result: { context, value } };
      }
      case "getSignaturesForAddress": {
        const address = String(params[0]);
        const options = (params[1] ?? {}) as { limit?: number; before?: string };
        const limit = options.limit ?? 1000;
        const touched = this.landed.filter((l) => l.keys.includes(address));
        const start = options.before === undefined ? 0 : touched.findIndex((l) => l.signature === options.before) + 1;
        const value = touched
          .slice(start, start + limit)
          .map((l) => ({ signature: l.signature, slot: l.slot, err: null, memo: null, blockTime: Number(l.blockTime), confirmationStatus: "confirmed" }));
        return { result: value };
      }
      case "getTransaction": {
        const tx = this.landed.find((l) => l.signature === String(params[0]));
        return { result: tx === undefined ? null : { slot: tx.slot, transaction: [base64Encode(tx.bytes), "base64"], meta: { err: null } } };
      }
      default:
        return { error: { code: -32601, message: `method not found: ${method}` } };
    }
  }

  private async simulate(wire: string, options: unknown): Promise<{ result: unknown }> {
    const tx = decode(wire);
    const run = await this.execute(tx);
    const addresses = (options as { accounts?: { addresses?: string[] } } | undefined)?.accounts?.addresses ?? [];
    const accounts = addresses.map((a) => this.accountJson(a, run.ledger));
    return { result: { context: { slot: this.height }, value: { err: run.err, logs: [], unitsConsumed: run.units, accounts } } };
  }

  private async send(wire: string): Promise<{ result: unknown } | { error: unknown }> {
    const tx = decode(wire);
    const signature = transactionId(tx);
    if (this.landed.some((l) => l.signature === signature)) {
      return { error: { code: PREFLIGHT_FAILURE, message: "already processed", data: { err: "AlreadyProcessed", logs: [] } } };
    }
    const run = await this.execute(tx);
    if (run.err !== null) return { error: { code: PREFLIGHT_FAILURE, message: "preflight failure", data: { err: run.err, logs: [] } } };
    if (this.dropped.has(signature)) return { result: signature };
    if (this.dropTransactions > 0) {
      this.dropTransactions--;
      this.dropped.add(signature);
      return { result: signature };
    }
    this.commit(tx, run.ledger);
    return { result: signature };
  }

  private async execute(tx: Transaction): Promise<Exec> {
    if (!(await verifyTransactionSignatures(tx)).every(Boolean)) return { err: "SignatureFailure", ledger: this.ledger, units: 0 };
    const lastValid = this.blockhashes.get(base58Encode(tx.message.recentBlockhash));
    if (lastValid === undefined || this.height > lastValid) return { err: "BlockhashNotFound", ledger: this.ledger, units: 0 };
    let ledger = this.ledger;
    let units = 0;
    let limit = Number.POSITIVE_INFINITY;
    const keys = tx.message.accountKeys;
    for (const [index, ix] of tx.message.instructions.entries()) {
      const program = keys[ix.programIdIndex]!;
      const accounts = ix.accountIndexes.map((i) => keys[i]!);
      const signer = (address: Address): boolean => keys.slice(0, tx.message.header.numRequiredSignatures).some((k) => addressEquals(k, address));
      if (addressEquals(program, PROGRAM_IDS.computeBudgetProgram)) {
        units += UNITS.computeBudget;
        if (ix.data[0] === 2) limit = new DataView(ix.data.buffer, ix.data.byteOffset).getUint32(1, true);
        continue;
      }
      const step = addressEquals(program, PROGRAM_IDS.associatedTokenProgram)
        ? this.createAta(ledger, index, accounts)
        : addressEquals(program, this.config.programId)
          ? this.program(ledger, index, accounts, ix.data, signer)
          : { err: ixError(index, "UnsupportedProgramId"), ledger, units: 0 };
      units += step.units;
      if (step.err !== null) return { err: step.err, ledger: this.ledger, units };
      ledger = step.ledger;
    }
    if (units > limit) return { err: ixError(tx.message.instructions.length - 1, "ComputationalBudgetExceeded"), ledger: this.ledger, units: limit };
    return { err: null, ledger, units };
  }

  private createAta(ledger: Ledger, index: number, accounts: readonly Address[]): Exec {
    const [, ata, wallet, mint] = accounts;
    if (ata === undefined || wallet === undefined || mint === undefined) return { err: ixError(index, "NotEnoughAccountKeys"), ledger, units: 0 };
    if (!addressEquals(associatedTokenAddress(wallet, mint).address, ata)) return { err: ixError(index, "InvalidSeeds"), ledger, units: 0 };
    const id = addressToBase58(ata);
    if (ledger.tokens.has(id)) return { err: null, ledger, units: UNITS.existingAta };
    const tokens = new Map([...ledger.tokens, [id, { owner: wallet, amount: 0n }]]);
    return { err: null, ledger: { ...ledger, tokens }, units: UNITS.createAta };
  }

  private program(ledger: Ledger, index: number, accounts: readonly Address[], data: Uint8Array, signer: (a: Address) => boolean): Exec {
    const fail = (code: number): Exec => ({ err: custom(index, code), ledger, units: 1_000 });
    switch (data[0]) {
      case 0:
        if (ledger.initialized) return fail(17);
        return { err: null, ledger: { ...ledger, initialized: true, lastPaidDay: 0n, resultKey: this.config.initialResultKey }, units: UNITS.init };
      case 1:
        return this.pay(ledger, index, accounts, data, signer, fail);
      case 2: {
        const [cold, , next] = accounts;
        if (cold === undefined || !addressEquals(cold, this.config.coldKey)) return fail(21);
        if (!signer(cold)) return fail(22);
        if (next === undefined || !signer(next)) return fail(27);
        if (!addressEquals(next, data.slice(1, 33))) return fail(28);
        if (addressEquals(next, ledger.resultKey)) return fail(25);
        return { err: null, ledger: { ...ledger, resultKey: next }, units: UNITS.rotate };
      }
      default:
        return fail(1);
    }
  }

  private pay(ledger: Ledger, index: number, accounts: readonly Address[], data: Uint8Array, signer: (a: Address) => boolean, fail: (code: number) => Exec): Exec {
    const [resultKey, , , , destination] = accounts;
    if (!ledger.initialized) return fail(4);
    if (resultKey === undefined || !addressEquals(resultKey, ledger.resultKey)) return fail(2);
    if (!signer(resultKey)) return fail(3);
    const day = readU64(data, 1);
    if (day <= ledger.lastPaidDay) return fail(12);
    const { open, end } = payoutWindow(day);
    if (this.now < open) return fail(14);
    if (this.now >= end) return fail(15);
    if (destination === undefined) return fail(20);
    if (addressEquals(destination, this.config.potTokenAccount)) return fail(11);
    if (ledger.potBalance === 0n) return fail(16);
    const id = addressToBase58(destination);
    const target = ledger.tokens.get(id);
    if (target === undefined) return { err: ixError(index, "InvalidAccountData"), ledger, units: 1_000 };
    const tokens = new Map([...ledger.tokens, [id, { ...target, amount: target.amount + ledger.potBalance }]]);
    return { err: null, ledger: { ...ledger, tokens, potBalance: 0n, lastPaidDay: day }, units: UNITS.pay };
  }

  private accountJson(address: string, ledger: Ledger): unknown {
    const json = (owner: Address, data: Uint8Array, lamports = 2_000_000n, executable = false) => ({
      lamports: Number(lamports),
      owner: addressToBase58(owner),
      executable,
      data: [base64Encode(data), "base64"],
      rentEpoch: 0,
      space: data.length,
    });
    if (address === addressToBase58(this.config.state)) {
      if (!ledger.initialized) return null;
      return json(this.config.programId, concatBytes(new Uint8Array([1]), u64le(ledger.lastPaidDay), ledger.resultKey));
    }
    if (address === addressToBase58(this.config.potTokenAccount)) {
      return json(PROGRAM_IDS.token2022Program, tokenData(this.config.mint, this.config.pot, ledger.potBalance));
    }
    const token = ledger.tokens.get(address);
    if (token !== undefined) return json(PROGRAM_IDS.token2022Program, tokenData(this.config.mint, token.owner, token.amount));
    const raw = this.accounts.get(address);
    if (raw !== undefined) return json(raw.owner, raw.data, raw.lamports, raw.executable);
    const lamports = ledger.lamports.get(address);
    return lamports === undefined ? null : json(PROGRAM_IDS.systemProgram, new Uint8Array(0), lamports);
  }
}

function decode(wire: string): Transaction {
  const bytes = base64Decode(wire);
  if (!bytes.ok) throw new Error("fake chain: invalid base64");
  const tx = deserializeTransaction(bytes.value);
  if (!tx.ok) throw new Error(`fake chain: ${tx.error}`);
  return tx.value;
}

function reply(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): HttpResponse {
  const lower = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, headers: { get: (name: string) => lower.get(name.toLowerCase()) ?? null }, text: async () => JSON.stringify(body) };
}
