// Captures the bench frames to PNG with the headless Chromium already on this machine.
// Usage: bun packages/games/src/pass-the-baton/demo/capture.ts <outDir> [shot ...]
// Builds bench.ts with Bun, opens index.html?<query> over CDP, writes <outDir>/<shot>.png
// and prints the frame costs measured in the page.

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const HERE = import.meta.dir;
const HOME = process.env.HOME ?? "";

/** Name and bench query of every reference frame. */
export const SHOTS: readonly (readonly [string, string])[] = [
  ["01-ready", "seed=1&tick=0"],
  ["02-lead-in", "seed=1&tick=34"],
  ["03-approach", "seed=1&leg=0&rel=-46"],
  ["04-zone-entry", "seed=1&leg=0&rel=-4"],
  ["05-perfect-impact", "seed=1&plan=0&leg=0&after=2"],
  ["06-perfect-callout", "seed=1&plan=0&leg=0&after=14"],
  ["07-good", "seed=2&plan=2&leg=0&after=10"],
  ["08-late", "seed=2&plan=5&leg=0&after=10"],
  ["09-drop-fall", "seed=3&plan=-40&leg=0&after=7"],
  ["10-drop-ground", "seed=3&plan=-40&leg=0&after=16"],
  ["11-overrun", "seed=4&plan=x&leg=0&after=9"],
  ["12-pan", "seed=1&plan=0&leg=0&after=22"],
  ["13-streak-approach", "seed=5&plan=0,1,0,-1,2,0,1,0&leg=8&rel=-20"],
  ["14-streak-perfect", "seed=5&plan=0,1,0,-1,2,0,1,0,0&leg=8&after=3"],
  ["15-end-card", "seed=5&plan=0,1,0,-1,2,0,1,0,0,2,-6,0,0,x,1,0,0,3,0,-2,0,0,1,0&end=3600"],
  ["16-time-up", "seed=6&plan=x&end=3600"],
];

/** Contact sheets for motion review (not part of the reference set). */
export const STRIPS: readonly (readonly [string, string])[] = [
  ["s1-start", "seed=1&tick=52&strip=8&every=3"],
  ["s2-handoff", "seed=1&plan=0&leg=0&rel=-6&strip=12&every=2"],
  ["s3-pan", "seed=1&plan=0&leg=0&after=4&strip=12&every=3"],
  ["s4-drop", "seed=3&plan=-40&leg=0&after=1&strip=12&every=2"],
  ["s5-overrun", "seed=4&plan=x&leg=0&after=1&strip=12&every=2"],
  ["s6-finish", "seed=5&plan=0&leg=23&rel=-4&strip=12&every=4"],
  ["s7-outro", "seed=5&plan=0,1,0,-1,2,0,1,0,0,2,-6,0,0,x,1,0,0,3,0,-2,0,0,1,0&end=0&strip=12&every=16"],
  ["perf-sync", "seed=5&plan=0,1,0,-1,2,0,1,0,0,2,-6,0,0,x,1,0,0,3,0,-2,0,0,1,0&end=3200&sync=1"],
];

function findChrome(): string {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const cache = join(HOME, "Library/Caches/ms-playwright");
  const shells = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort() : [];
  for (const dir of shells.reverse()) {
    const bin = join(cache, dir, "chrome-headless-shell-mac-arm64/chrome-headless-shell");
    if (existsSync(bin)) return bin;
  }
  const app = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(app)) return app;
  throw new Error("No Chromium found under ~/Library/Caches/ms-playwright or /Applications");
}

async function waitFor<T>(probe: () => Promise<T | null>, ms: number): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await probe().catch(() => null);
    if (value !== null) return value;
    await Bun.sleep(80);
  }
  throw new Error("timeout");
}

interface Target {
  readonly type: string;
  readonly webSocketDebuggerUrl: string;
}

const args = process.argv.slice(2);
const outDir = resolve(args[0] ?? join(HERE, "build/shots"));
const wanted = args.slice(1);
const all = [...SHOTS, ...STRIPS];
const shots = wanted.length > 0 ? all.filter(([name]) => wanted.some((w) => name.includes(w))) : SHOTS;
mkdirSync(outDir, { recursive: true });

const built = await Bun.build({ entrypoints: [join(HERE, "bench.ts")], outdir: join(HERE, "build"), target: "browser", minify: false });
if (!built.success) {
  for (const log of built.logs) process.stderr.write(`${String(log)}\n`);
  process.exit(1);
}

const port = 9800 + Math.floor(Math.random() * 150);
const profile = join(HERE, "build", `profile-${port}`);
const chrome = Bun.spawn([findChrome(), "--headless", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--allow-file-access-from-files", "--no-first-run", "--hide-scrollbars", "about:blank"], {
  stdout: "ignore",
  stderr: "ignore",
});

const target = await waitFor(async () => {
  const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Target[];
  return list.find((t) => t.type === "page") ?? null;
}, 15_000);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
let nextId = 0;
const pending = new Map<number, (value: unknown) => void>();
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: unknown };
  if (msg.id !== undefined) pending.get(msg.id)?.(msg.error ? { error: msg.error } : msg.result);
});
function send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const id = ++nextId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((ok) => pending.set(id, ok));
}
async function evaluate(expression: string): Promise<unknown> {
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as { result?: { value?: unknown }; exceptionDetails?: unknown };
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}

await send("Runtime.enable");
const page = `file://${join(HERE, "index.html")}`;
for (const [name, query] of shots) {
  await send("Page.navigate", { url: `${page}?${query}` });
  const status = await waitFor(async () => {
    const v = await evaluate("window.__status ?? null");
    return typeof v === "string" ? v : null;
  }, 120_000);
  if (status !== "done") {
    process.stderr.write(`${name}: ${status}\n`);
    continue;
  }
  const data = (await evaluate("document.querySelector('canvas').toDataURL('image/png')")) as string;
  const file = join(outDir, `${name}.png`);
  await Bun.write(file, Buffer.from(data.replace(/^data:image\/png;base64,/, ""), "base64"));
  process.stdout.write(`${name}  ${String(await evaluate("window.__report ?? ''"))}\n`);
}

ws.close();
chrome.kill();
await chrome.exited;
rmSync(profile, { recursive: true, force: true });
