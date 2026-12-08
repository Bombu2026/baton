// Staff sheet: four employees, every pose, and a run cycle strip.

import { groundShadow } from "../src/kit";
import { EMPLOYEES, STAFF_POSES, drawEmployee, runPhase, staffPose } from "../src/people";
import { caption, divider, note, paper, title, type Sheet } from "./sheet-kit";

const W = 2400;
const H = 2900;

export const staffSheet: Sheet = {
  w: W,
  h: H,
  draw(ctx) {
    paper(ctx, W, H);
    title(ctx, "BATON CORP. STAFF", "Four original employees. Run with knees, wait, reach back, cheer, baton dropped, idle.");
    STAFF_POSES.forEach((name, i) => caption(ctx, name.toUpperCase(), 330 + i * 360, 196, 26));
    EMPLOYEES.forEach((look, row) => {
      const ground = 640 + row * 500;
      caption(ctx, look.name.toUpperCase(), 90, ground - 160, 28);
      note(ctx, look.role, 90, ground - 124, 22, "center");
      STAFF_POSES.forEach((name, i) => {
        const x = 330 + i * 360;
        groundShadow(ctx, x, ground, 90, 14, 0.16);
        drawEmployee(ctx, { x, y: ground, scale: 1.12, look, pose: staffPose(name, name === "cheer" ? 0.25 : 0.1 + row * 0.07) });
      });
    });
    divider(ctx, 60, 2600, W - 60, 2600);
    const look = EMPLOYEES[0];
    if (!look) return;
    for (let i = 0; i < 8; i++) {
      const x = 200 + i * 280;
      const t = (i / 8) * 0.5;
      groundShadow(ctx, x, 2840, 70, 10, 0.14);
      drawEmployee(ctx, { x, y: 2840, scale: 0.8, look, pose: staffPose("run", t) });
      caption(ctx, `${Math.round((runPhase(t) / (Math.PI * 2)) * 8)}/8`, x + 80, 2660, 18);
    }
  },
};
