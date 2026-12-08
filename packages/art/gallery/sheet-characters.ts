// Characters sheet: the CEO sheet above the staff sheet.

import { ceoSheet } from "./sheet-ceo";
import { staffSheet } from "./sheet-staff";
import type { Sheet } from "./sheet-kit";

export const charactersSheet: Sheet = {
  w: 2400,
  h: ceoSheet.h + staffSheet.h,
  draw(ctx) {
    ceoSheet.draw(ctx);
    ctx.save();
    ctx.translate(0, ceoSheet.h);
    staffSheet.draw(ctx);
    ctx.restore();
  },
};
