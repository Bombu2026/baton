import type { GameModule } from "@baton/engine";
import { createAimChannel } from "./aim";
import { attachInput } from "./input";
import { createRenderer } from "./render";
import { suggestionBoxGame, type SuggestionState } from "./rules";

// One channel per module: the drag in progress is shown by the renderer, never recorded.
const aimChannel = createAimChannel();

export const suggestionBoxModule: GameModule<SuggestionState> = {
  definition: suggestionBoxGame,
  meta: {
    title: "Suggestion Box",
    tagline: "Every suggestion is read by leadership. Provided it lands in the box.",
    howToPlay: [
      "Drag up and release to throw the baton: direction aims, length sets power.",
      "Mind the air conditioning. The box moves after each of your 12 throws.",
      "Clean 3, rim 2. From the fourth clean throw in a row, points double.",
    ],
  },
  createRenderer: () => createRenderer(aimChannel),
  attachInput: (target, toLogical, emit) => attachInput(target, toLogical, emit, aimChannel),
};

/** The same game for a page that shows the start invitation and the result itself. */
export const suggestionBoxHosted: GameModule<SuggestionState> = {
  ...suggestionBoxModule,
  createRenderer: () => createRenderer(aimChannel, { hosted: true }),
};

export { suggestionBoxGame } from "./rules";
export type { SuggestionState } from "./rules";
export default suggestionBoxModule;
