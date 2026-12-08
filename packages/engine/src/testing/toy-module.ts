import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../host/constants";
import type { GameModule } from "../host/types";
import { TOY_HALF, TOY_TAP, toyGame, type ToyState } from "./toy-game";

export const toyModule: GameModule<ToyState> = {
  definition: toyGame,
  meta: {
    title: "Toy taps",
    tagline: "Tap the square before it moves.",
    howToPlay: ["Tap the square.", "Each hit scores one point."],
  },
  createRenderer: () => ({
    draw: (ctx, state) => {
      ctx.fillStyle = "#101418";
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.fillStyle = "#f5c518";
      ctx.fillRect(state.targetX - TOY_HALF, state.targetY - TOY_HALF, 2 * TOY_HALF, 2 * TOY_HALF);
      ctx.fillStyle = "#ffffff";
      ctx.font = "16px sans-serif";
      ctx.fillText(String(state.hits), 12, 24);
    },
  }),
  attachInput: (target, toLogical, emit) => {
    const onDown = (event: PointerEvent): void => {
      event.preventDefault();
      const point = toLogical(event.clientX, event.clientY);
      emit(TOY_TAP, point.x, point.y);
    };
    target.addEventListener("pointerdown", onDown);
    return () => target.removeEventListener("pointerdown", onDown);
  },
};
