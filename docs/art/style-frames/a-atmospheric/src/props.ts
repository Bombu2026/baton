import { alpha, ellipsePath, type Ctx, type Pt } from "./canvas";
import { BRAND } from "./palette";

const BILL_W = 11;
const BILL_H = 5.6;

// A banknote mid-flutter: two halves folded along the short axis, the far half in shade.
export function drawBill(ctx: Ctx, at: Pt, angle: number, fold: number, light = 1): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(angle);
  const half = BILL_W / 2;
  const bend = fold * 1.6;
  ctx.beginPath();
  ctx.moveTo(-half, -BILL_H / 2 + bend);
  ctx.lineTo(0, -BILL_H / 2);
  ctx.lineTo(0, BILL_H / 2);
  ctx.lineTo(-half, BILL_H / 2 + bend);
  ctx.closePath();
  ctx.fillStyle = light > 0.5 ? "#c9d9a8" : "#5f8a74";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -BILL_H / 2);
  ctx.lineTo(half, -BILL_H / 2 - bend * 0.5);
  ctx.lineTo(half, BILL_H / 2 - bend * 0.5);
  ctx.lineTo(0, BILL_H / 2);
  ctx.closePath();
  ctx.fillStyle = light > 0.5 ? "#f4efc8" : "#8fb39c";
  ctx.fill();
  ctx.strokeStyle = alpha(BRAND.green, 0.75);
  ctx.lineWidth = 0.45;
  ctx.strokeRect(-half + 1, -BILL_H / 2 + 1 + bend * 0.5, BILL_W - 2, BILL_H - 2);
  ellipsePath(ctx, 0.2, 0, 1.6, 1.6);
  ctx.fillStyle = alpha(BRAND.green, 0.85);
  ctx.fill();
  ctx.restore();
}

export function drawSpark(ctx: Ctx, at: Pt, size: number, color: string): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.beginPath();
  const inner = size * 0.22;
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? size : inner;
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
