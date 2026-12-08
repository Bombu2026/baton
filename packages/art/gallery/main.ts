// Gallery entry: draws one sheet into the canvas, chosen by ?sheet=<name>.

import { loadArtFonts } from "../src/fonts";
import type { Sheet } from "./sheet-kit";
import { batonSheet } from "./sheet-baton";
import { ceoSheet } from "./sheet-ceo";
import { staffSheet } from "./sheet-staff";
import { charactersSheet } from "./sheet-characters";
import { propsSheet } from "./sheet-props";
import { hudSheet } from "./sheet-hud";
import { benchSheet } from "./bench";
import { benchPartsSheet } from "./bench-parts";
import { cabinetSheet, ductSheet, ductStripSheet, openSpaceSheet, relaySheet } from "./sheet-scenes";

declare global {
  interface Window {
    __status?: string;
    __sheets?: string[];
    __report?: string;
  }
}

const SHEETS: Record<string, Sheet> = {
  baton: batonSheet,
  ceo: ceoSheet,
  staff: staffSheet,
  characters: charactersSheet,
  props: propsSheet,
  hud: hudSheet,
  bench: benchSheet,
  "bench-parts": benchPartsSheet,
  duct: ductSheet,
  "duct-strip": ductStripSheet,
  relay: relaySheet,
  openspace: openSpaceSheet,
  cabinet: cabinetSheet,
};

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const name = params.get("sheet") ?? "baton";
  const nav = document.getElementById("nav");
  if (nav) {
    for (const key of Object.keys(SHEETS)) {
      const a = document.createElement("a");
      a.href = `?sheet=${key}`;
      a.textContent = key;
      nav.append(a);
    }
  }
  if (name === "list") {
    window.__sheets = Object.keys(SHEETS);
    return;
  }
  await loadArtFonts("../../../apps/site/public/fonts/");
  const sheet = SHEETS[name];
  const canvas = document.querySelector("canvas");
  const ctx = canvas?.getContext("2d");
  if (!sheet || !canvas || !ctx) {
    window.__status = `unknown sheet ${name}`;
    return;
  }
  canvas.width = sheet.w;
  canvas.height = sheet.h;
  sheet.draw(ctx);
  window.__status = "done";
}

main().catch((error: unknown) => {
  window.__status = `error: ${error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error)}`;
});
