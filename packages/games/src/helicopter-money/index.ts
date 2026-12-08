import type { GameModule } from "@baton/engine";
import { attachHeliInput } from "./input";
import { createHeliRenderer } from "./render";
import { helicopterMoneyGame, type HeliState } from "./rules";

export { helicopterMoneyGame, type HeliState } from "./rules";

export const helicopterMoney: GameModule<HeliState> = {
  definition: helicopterMoneyGame,
  meta: {
    title: "Helicopter Money",
    tagline: "Quantitative easing, delivered through the air ducts by the CEO in person.",
    howToPlay: [
      "Tap, or press Space, to spin the baton rotor and climb.",
      "Fly through each gap: 10 points, 15 dead center.",
      "One bump ends the flight. You have 90 seconds.",
    ],
  },
  createRenderer: createHeliRenderer,
  attachInput: attachHeliInput,
};

/** The same game for a page that shows the start invitation and the result itself. */
export const helicopterMoneyHosted: GameModule<HeliState> = {
  ...helicopterMoney,
  createRenderer: () => createHeliRenderer({ hosted: true }),
};

export default helicopterMoney;
