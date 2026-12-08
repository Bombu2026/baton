// Captures the render bench to PNG with the headless Chromium already on this machine.
// Usage: bun packages/games/src/stack-ranking/demo/capture.ts <outDir> name=query [name=query ...]
// Example: bun .../capture.ts /tmp/shots start=at=start drop=at=land&ms=40
// With no shot given, captures the standard set. Prints the bench report of each shot.

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const HERE = import.meta.dir;
const HOME = process.env.HOME ?? "";

export const STANDARD_SHOTS: Readonly<Record<string, string>> = {
  "01-ready": "at=start",
  "02-first-fall": "at=first",
  "03-move": "at=move&ms=45",
  "04-turn": "at=turn&ms=50",
  "05-half-full": "bot=noisy&blunder=55&at=half&ms=300",
  "05b-danger": "bot=noisy&blunder=65&at=danger&ms=200",
  "06-drop": "at=land&ms=60",
  "07-landed": "at=land&ms=150",
  "08-filed": "at=clear1&ms=300",
  "09-double-filed": "at=clear2&ms=330",
  "10-quarter": "at=1350&ms=420",
  "11-last-seconds": "at=last&ms=60",
  "12-quarter-closed": "at=end&ms=500",
  "13-end-time": "at=end&ms=3600",
  "14-cabinet-falls": "bot=noisy&blunder=80&at=end&ms=760",
  "15-end-full": "bot=noisy&blunder=80&at=end&ms=3800",
};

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

async function waitFor<T>(probe: () => Promise<T | null>, ms = 20_000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await probe().catch(() => null);
    if (value !== null) return value;
    await Bun.sleep(60);
  }
  throw new Error("timeout");
}

const args = process.argv.slice(2);
const outDir = resolve(args[0] ?? join(HERE, "build/shots"));
const given = args.slice(1).map((a) => {
  const k = a.indexOf("=");
  return [a.slice(0, k), a.slice(k + 1)] as const;
});
const shots = given.length > 0 ? given : Object.entries(STANDARD_SHOTS);
mkdirSync(outDir, { recursive: true });

const built = await Bun.build({ entrypoints: [join(HERE, "bench.ts")], outdir: join(HERE, "build"), target: "browser", minify: false });
if (!built.success) {
  for (const log of built.logs) process.stderr.write(`${String(log)}\n`);
  process.exit(1);
}

const port = 9800 + Math.floor(Math.random() * 300);
const profile = join(HERE, "build", `profile-${port}`);
const chrome = Bun.spawn(
  [findChrome(), "--headless", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--allow-file-access-from-files", "--no-first-run", "--hide-scrollbars", ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(" ") : []), "about:blank"],
  { stdout: "ignore", stderr: "ignore" },
);

interface Target {
  readonly type: string;
  readonly webSocketDebuggerUrl: string;
}

const target = await waitFor(async () => {
  const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Target[];
  return list.find((t) => t.type === "page") ?? null;
});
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
  process.stdout.write(`${file}  ${String((await evaluate("window.__report ?? ''")) ?? "")}\n`);
}

ws.close();
chrome.kill();
await chrome.exited;
rmSync(profile, { recursive: true, force: true });
