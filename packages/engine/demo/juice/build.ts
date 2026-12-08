// Builds the standalone demo page: bundles main.ts and inlines it into template.html.
// Run with: bun packages/engine/demo/juice/build.ts
import { join } from "node:path";

const here = import.meta.dir;
const built = await Bun.build({ entrypoints: [join(here, "main.ts")], target: "browser", format: "iife", minify: false });
if (!built.success) {
  for (const message of built.logs) process.stderr.write(`${String(message)}\n`);
  process.exit(1);
}
const output = built.outputs[0];
if (output === undefined) throw new Error("demo build: no output");
const script = (await output.text()).replaceAll("</script", "<\\/script");
const template = await Bun.file(join(here, "template.html")).text();
const marker = "/*BUNDLE*/";
if (!template.includes(marker)) throw new Error("demo build: template has no bundle marker");
await Bun.write(join(here, "index.html"), template.replace(marker, () => script));
process.stdout.write(`demo build: index.html (${Math.round(script.length / 1024)} KiB of script)\n`);
