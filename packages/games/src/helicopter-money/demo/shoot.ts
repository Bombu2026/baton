// Captures the render bench with the headless Chromium already on this machine (no install).
// Usage: bun packages/games/src/helicopter-money/demo/shoot.ts <outDir> [shot ...] [--perf]
// Builds bench.ts into a page in the OS temp folder, opens it over CDP for each shot, and
// writes <outDir>/<shot>.png at 1080x1920 (the game frame at 3x).

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HERE = import.meta.dir;
const ROOT = resolve(HERE, "../../../../..");
const HOME = process.env.HOME ?? "";

/** Name of each capture and the bench query that shows it. */
export const SHOTS: Readonly<Record<string, string>> = {
  "01-ready": "scenario=idle&moment=tick&value=80",
  "02-ready-sputter": "scenario=idle&moment=tick&value=165",
  "03-launch": "scenario=late-start&moment=tap&nth=1&offset=5",
  "04-tap": "scenario=perfect&moment=tap&nth=14&offset=3",
  "05-pass-plain": "scenario=noisy&moment=plain&nth=1&offset=4",
  "06-centered": "scenario=perfect&moment=centered&nth=4&offset=5",
  "07-before-crash": "scenario=partition&moment=end&offset=-7&ms=-1",
  "08-crash": "scenario=partition&moment=end&ms=60",
  "09-crash-fall": "scenario=partition&moment=end&ms=650",
  "10-end": "scenario=partition&moment=end&ms=2900",
  "11-time-up": "scenario=perfect&moment=end&ms=2900",
  "12-hurry": "scenario=perfect&moment=tick&value=5000",
  "13-interp-120hz": "scenario=perfect&moment=tap&nth=30&offset=2&fps=120",
};

/** Film strips: several frames of one moment, cropped around the CEO. */
export const STRIPS: Readonly<Record<string, string>> = {
  "strip-tap": "mode=strip&scenario=perfect&moment=tap&nth=20&offsets=-1,0,1,2,3,5,8,12,18",
  "strip-centered": "mode=strip&scenario=perfect&moment=sample&nth=6&offsets=-2,0,2,5,9,14,20,28,40",
  "strip-plain": "mode=strip&scenario=noisy&moment=plain&nth=1&offsets=-24,-20,-14,-6,0,4,10,20,34",
  "strip-crash": "mode=strip&scenario=partition&moment=end&offsets=-10,-5,-2,0,4,9,16,28,50&crop=0,900,620,880",
  "strip-danger": "mode=strip&scenario=partition&moment=end&offsets=-16,-12,-9,-7,-5,-3,-1&crop=180,1080,300,360",
  "strip-time-up": "mode=strip&scenario=perfect&moment=end&offsets=-2,0,10,25,40,55,70,85,110&crop=0,192,1080,1584",
  "strip-launch": "mode=strip&scenario=late-start&moment=tap&nth=1&offsets=-30,-1,0,2,4,7,11,16,24",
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
  throw new Error("No Chromium under ~/Library/Caches/ms-playwright or /Applications");
}

async function buildPage(work: string): Promise<string> {
  const built = await Bun.build({ entrypoints: [join(HERE, "bench.ts")], target: "browser", format: "iife", minify: false });
  if (!built.success) {
    for (const log of built.logs) process.stderr.write(`${String(log)}\n`);
    throw new Error("bench build failed");
  }
  const script = (await built.outputs[0]!.text()).replaceAll("</script", "<\\/script");
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#0a1c15}canvas{display:block;width:360px;height:640px}</style></head><body><canvas></canvas><script>${script}</script></body></html>`;
  const page = join(work, "bench.html");
  await Bun.write(page, html);
  return page;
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

interface Target {
  readonly type: string;
  readonly webSocketDebuggerUrl: string;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const perf = args.includes("--perf");
  const positional = args.filter((a) => !a.startsWith("--"));
  const outDir = resolve(positional[0] ?? join(tmpdir(), "heli-shots"));
  const wanted = positional.slice(1);
  const names = wanted.length > 0 ? wanted : Object.keys(SHOTS);
  mkdirSync(outDir, { recursive: true });
  const work = join(tmpdir(), `heli-bench-${process.pid}`);
  mkdirSync(work, { recursive: true });
  const page = pathToFileURL(await buildPage(work)).href;
  const fonts = `${pathToFileURL(join(ROOT, "apps/site/public/fonts")).href}/`;

  const port = 9800 + Math.floor(Math.random() * 150);
  const chrome = Bun.spawn(
    [findChrome(), "--headless", `--remote-debugging-port=${port}`, `--user-data-dir=${join(work, "profile")}`, "--allow-file-access-from-files", "--no-first-run", "--hide-scrollbars", "about:blank"],
    { stdout: "ignore", stderr: "ignore" },
  );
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
  const send = (method: string, params: Record<string, unknown> = {}): Promise<unknown> => {
    const id = ++nextId;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((ok) => pending.set(id, ok));
  };
  const evaluate = async (expression: string): Promise<unknown> => {
    const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as { result?: { value?: unknown } };
    return r.result?.value;
  };
  await send("Runtime.enable");

  const run = async (name: string, query: string): Promise<void> => {
    await send("Page.navigate", { url: `${page}?${query}&fonts=${encodeURIComponent(fonts)}` });
    const status = await waitFor(async () => {
      const v = await evaluate("window.__status ?? null");
      return typeof v === "string" ? v : null;
    }, 120_000);
    const report = String((await evaluate("window.__report ?? ''")) ?? "");
    if (status !== "done") {
      process.stderr.write(`${name}: ${status}\n`);
      return;
    }
    if (!perf) {
      const data = (await evaluate("document.querySelector('canvas').toDataURL('image/png')")) as string;
      await Bun.write(join(outDir, `${name}.png`), Buffer.from(data.replace(/^data:image\/png;base64,/, ""), "base64"));
    }
    process.stdout.write(`${name}  ${report}\n`);
  };

  if (perf) {
    await run("parts", "mode=parts");
    await run("perf-js-only", "scenario=perfect&mode=perf&flush=0");
    await run("perf-rasterised", "scenario=perfect&mode=perf");
    await run("perf-crash-rasterised", "scenario=partition&mode=perf");
  } else {
    for (const name of names) {
      // A shot may also be given as a raw bench query: "name=scenario=...&moment=...".
      const raw = name.includes("=") ? name.slice(name.indexOf("=") + 1) : undefined;
      const query = SHOTS[name] ?? STRIPS[name] ?? raw;
      if (query === undefined) process.stderr.write(`unknown shot ${name}\n`);
      else await run(name.split("=")[0]!, query);
    }
  }
  ws.close();
  chrome.kill();
  await chrome.exited;
  rmSync(work, { recursive: true, force: true });
}

await main();
