import { err, ok, type Result } from "@baton/engine";

export type ArgSpec = {
  readonly values: readonly string[];
  readonly flags?: readonly string[];
  readonly positionals?: number;
};
export type Args = {
  readonly positionals: readonly string[];
  readonly values: ReadonlyMap<string, string>;
  readonly flags: ReadonlySet<string>;
};

const U64_MAX = (1n << 64n) - 1n;
const DIGITS = /^\d{1,20}$/;

// `--name value` pairs and bare `--flag`s. Anything else is refused: an unknown option, a
// missing value, an option given twice or a stray word.
export function parseArgs(argv: readonly string[], spec: ArgSpec): Result<Args, string> {
  const positionals: string[] = [];
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    if (spec.flags?.includes(arg) === true) {
      flags.add(arg);
      continue;
    }
    if (!spec.values.includes(arg)) return err(`unknown option ${arg}`);
    if (values.has(arg)) return err(`${arg} is given twice`);
    const value = argv[i + 1];
    if (value === undefined) return err(`${arg} needs a value`);
    values.set(arg, value);
    i++;
  }
  const allowed = spec.positionals ?? 0;
  if (positionals.length > allowed) return err(`unexpected argument ${positionals[allowed]}`);
  return ok({ positionals, values, flags });
}

// A u64 in decimal digits. `undefined` stays absent (null).
export function parseU64(text: string | undefined, name: string): Result<bigint | null, string> {
  if (text === undefined) return ok(null);
  if (!DIGITS.test(text)) return err(`${name} takes a whole number`);
  const value = BigInt(text);
  return value <= U64_MAX ? ok(value) : err(`${name} is above u64`);
}
