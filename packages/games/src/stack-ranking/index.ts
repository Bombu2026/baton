import type { GameModule } from "@baton/engine";
import { attachStackInput } from "./input";
import { createStackRenderer } from "./render";
import { stackRankingGame, type StackState } from "./rules";

export const stackRanking: GameModule<StackState> = {
  definition: stackRankingGame,
  meta: {
    title: "Stack Ranking",
    tagline: "HR needs everyone ranked by Friday. Vertically.",
    howToPlay: [
      "Swipe sideways to move the baton one column per notch. Tap to rotate it.",
      "Flick down to drop it. A full row gets filed: 100, 300, 600 or 1,000 points.",
      "You have 90 seconds. The drawer closes early if a baton no longer fits.",
    ],
  },
  createRenderer: createStackRenderer,
  attachInput: attachStackInput,
};

/** The same game for a page that shows the start invitation and the result itself. */
export const stackRankingHosted: GameModule<StackState> = {
  ...stackRanking,
  createRenderer: () => createStackRenderer({ hosted: true }),
};

export default stackRanking;
export { stackRankingGame, type StackState } from "./rules";
