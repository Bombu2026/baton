import { blitStatic, defaultCanvasFactory, paintStatic, type CanvasFactory, type Ctx, type LayerCanvas, type StaticLayer } from "@baton/art";
import type { BoardLayer } from "./render-board";
import { drawHudBandOnly } from "./render-hud";
import { ART_H, ART_W, HUD_H } from "./render-layout";
import { CABINET_BOX, paintCabinet, paintCabinetShadow, paintRoom } from "./render-scene";
import type { StackView } from "./render-track";

// The painted caches. A full-screen blit is the most expensive thing in a frame, so in play
// the office and the settled board are merged into one picture, refreshed when a baton is
// filed; the room and the cabinet only come apart when the cabinet falls over.
function paintOffice(ctx: Ctx): void {
  paintRoom(ctx);
  paintCabinetShadow(ctx);
  paintCabinet(ctx);
}

interface StillLayers {
  readonly office: StaticLayer;
  readonly band: StaticLayer;
}

// The office and the HUD band never change: with the default canvases they are painted once per
// pixel ratio for the page, so the site's preview paints them and the run that follows finds them.
const SHARED_STILLS = new Map<number, StillLayers>();
const MAX_SHARED_STILLS = 2;

function paintStills(ratio: number, factory: CanvasFactory): StillLayers {
  const o = { pixelRatio: ratio, factory };
  return { office: paintStatic(o, 0, 0, ART_W, ART_H, paintOffice), band: paintStatic(o, 0, 0, ART_W, HUD_H, drawHudBandOnly) };
}

function stillsFor(ratio: number, factory: CanvasFactory): StillLayers {
  if (factory !== defaultCanvasFactory) return paintStills(ratio, factory);
  const known = SHARED_STILLS.get(ratio);
  if (known !== undefined) return known;
  const made = paintStills(ratio, factory);
  SHARED_STILLS.set(ratio, made);
  const oldest = SHARED_STILLS.keys().next().value;
  if (SHARED_STILLS.size > MAX_SHARED_STILLS && oldest !== undefined) SHARED_STILLS.delete(oldest);
  return made;
}

export class Layers {
  private office: StaticLayer | null = null;
  private room: StaticLayer | null = null;
  private cabinet: StaticLayer | null = null;
  private band: StaticLayer | null = null;
  private base: LayerCanvas | null = null;
  private baseVersion = -1;
  private ratio = 0;

  constructor(private readonly factory: CanvasFactory | null) {}

  private sync(ratio: number): void {
    if (this.factory === null || ratio === this.ratio) return;
    const stills = stillsFor(ratio, this.factory);
    this.office = stills.office;
    this.band = stills.band;
    this.room = null;
    this.cabinet = null;
    this.base = null;
    this.baseVersion = -1;
    this.ratio = ratio;
  }

  /** Office and cabinet with the board as it rests: one blit. */
  drawSettled(ctx: Ctx, view: StackView, board: BoardLayer, ratio: number): void {
    this.sync(ratio);
    if (this.factory === null || this.office === null) {
      paintOffice(ctx);
      board.draw(ctx, view, ratio);
      return;
    }
    if (this.base === null || this.baseVersion !== view.version) {
      this.base ??= this.factory(this.office.canvas.width, this.office.canvas.height);
      const b = this.base.getContext("2d") as Ctx;
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, this.base.width, this.base.height);
      b.drawImage(this.office.canvas, 0, 0);
      b.scale(ratio, ratio);
      board.draw(b, view, ratio);
      this.baseVersion = view.version;
    }
    ctx.drawImage(this.base, 0, 0, ART_W, ART_H);
  }

  /** Office and cabinet without the board, for frames where the board moves on its own. */
  drawOffice(ctx: Ctx, ratio: number): void {
    this.sync(ratio);
    if (this.office !== null) blitStatic(ctx, this.office);
    else paintOffice(ctx);
  }

  drawRoom(ctx: Ctx, ratio: number): void {
    this.sync(ratio);
    if (this.factory === null) {
      paintRoom(ctx);
      return;
    }
    this.room ??= paintStatic({ pixelRatio: ratio, factory: this.factory }, 0, 0, ART_W, ART_H, paintRoom);
    blitStatic(ctx, this.room);
  }

  drawCabinet(ctx: Ctx, ratio: number): void {
    this.sync(ratio);
    if (this.factory === null) {
      paintCabinet(ctx);
      return;
    }
    this.cabinet ??= paintStatic({ pixelRatio: ratio, factory: this.factory }, CABINET_BOX.x, CABINET_BOX.y, CABINET_BOX.w, CABINET_BOX.h, paintCabinet);
    blitStatic(ctx, this.cabinet);
  }

  drawBand(ctx: Ctx, ratio: number): void {
    this.sync(ratio);
    if (this.band !== null) blitStatic(ctx, this.band);
    else drawHudBandOnly(ctx);
  }
}
