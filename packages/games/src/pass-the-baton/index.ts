import type { GameModule } from "@baton/engine";
import { attachInput } from "./input";
import { createPassRenderer, createRenderer } from "./render";
import { passTheBatonGame, type PassState } from "./rules";

export const passTheBaton: GameModule<PassState> = {
  definition: passTheBatonGame,
  meta: {
    title: "Pass the Baton",
    tagline: "Seamless handoffs are a core competency. Dropped ones are a calendar invite.",
    howToPlay: [
      "Tap anywhere (or press Space) when the baton crosses the white line.",
      "Exact tick: 100 points, 7 fewer per tick off. Outside the green zone, it's dropped.",
      "A drop scores 0 and costs one second. 24 handoffs, one clock.",
    ],
  },
  createRenderer,
  attachInput,
};

/** The same game for a page that shows the start invitation and the result itself. */
export const passTheBatonHosted: GameModule<PassState> = {
  ...passTheBaton,
  createRenderer: () => createPassRenderer({ hosted: true }),
};

export { passTheBatonGame, type PassState } from "./rules";
export { noisyBot, perfectBot } from "./bot";
export default passTheBaton;
