// Renders gallery sheets to PNG with the headless Chromium already on this machine.
// Usage: bun packages/art/gallery/render.ts <outDir> [sheet ...] [--bench]
// Builds gallery/main.ts with Bun, opens gallery/index.html?sheet=<name> over CDP,
// and writes each canvas as <outDir>/<sheet>.png. With --bench, prints frame costs.

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const HERE = import.meta.dir;
const HOME = process.env.HOME ?? "";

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

const args = process.argv.slice(2);
const bench = args.includes("--bench");
const positional = args.filter((a) => !a.startsWith("--"));
const outDir = resolve(positional[0] ?? join(HERE, "build/shots"));
const sheets = positional.slice(1);
mkdirSync(outDir, { recursive: true });

const built = await Bun.build({ entrypoints: [join(HERE, "main.ts")], outdir: join(HERE, "build"), target: "browser", minify: false });
if (!built.success) {
  for (const log of built.logs) process.stderr.write(`${String(log)}\n`);
  process.exit(1);
}

const port = 9400 + Math.floor(Math.random() * 400);
const profile = join(HERE, "build", `profile-${port}`);
const chrome = Bun.spawn(
  [
    findChrome(),
    "--headless",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--allow-file-access-from-files",
    "--no-first-run",
    "--hide-scrollbars",
    ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(" ") : []),
    "about:blank",
  ],
  { stdout: "ignore", stderr: "ignore" },
);

async function waitFor<T>(probe: () => Promise<T | null>, ms = 15_000): Promise<T> {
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
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
    result?: { value?: unknown };
    exceptionDetails?: unknown;
  };
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
}

await send("Runtime.enable");
const page = `file://${join(HERE, "index.html")}`;
const list = sheets.length > 0 ? sheets : ((await (async () => {
  await send("Page.navigate", { url: `${page}?sheet=list` });
  return waitFor(async () => {
    const v = await evaluate("window.__sheets ?? null");
    return Array.isArray(v) ? (v as string[]) : null;
  });
})()) as string[]);

for (const sheet of list) {
  await send("Page.navigate", { url: `${page}?sheet=${sheet}${bench ? "&bench=1" : ""}` });
  const status = await waitFor(async () => {
    const v = await evaluate("window.__status ?? null");
    return typeof v === "string" ? v : null;
  }, 60_000);
  if (status !== "done") {
    process.stderr.write(`${sheet}: ${status}\n`);
    continue;
  }
  const data = (await evaluate("document.querySelector('canvas').toDataURL('image/png')")) as string;
  const file = join(outDir, `${sheet}.png`);
  await Bun.write(file, Buffer.from(data.replace(/^data:image\/png;base64,/, ""), "base64"));
  const report = await evaluate("window.__report ?? ''");
  process.stdout.write(`${file}${report ? `  ${String(report)}` : ""}\n`);
}

ws.close();
chrome.kill();
await chrome.exited;
rmSync(profile, { recursive: true, force: true });
