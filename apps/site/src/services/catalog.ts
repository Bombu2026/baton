import type { GameModule } from '@baton/engine';
import { dayNumber } from '../lib/time';
import type { Day, GameCatalog, GameInfo } from './types';

export interface CatalogDeps {
  readonly games: readonly GameModule<unknown>[];
  readonly gameForDay: (day: number) => GameModule<unknown>;
}

// Presentation only: the gesture a game expects, in a few words, under the start pill, on a touch
// screen and with a mouse and keys. The games draw no prompt of their own on the site, so this
// line is the only one. Unknown games fall back.
interface Gesture {
  readonly touch: string;
  readonly desk: string;
}
const GESTURES: Readonly<Record<string, Gesture>> = {
  'pass-the-baton': { touch: 'Tap when the baton hits the line', desk: 'Click or press Space when the baton hits the line' },
  'suggestion-box': { touch: 'Drag up and let go to throw', desk: 'Drag up and release to throw' },
  'helicopter-money': { touch: 'Tap to climb through the gaps', desk: 'Click or press Space to climb through the gaps' },
  'stack-ranking': { touch: 'Slide to move, tap to turn, flick down to drop', desk: 'Arrows to move and turn, Space to drop' },
};
const FALLBACK_GESTURE: Gesture = { touch: 'See how to play', desk: 'See how to play' };
// Games whose first move is a plain tap that also ends their waiting: the tap that starts the
// run is handed to the game as that first move, so one gesture both starts and plays.
const START_TAPS: ReadonlySet<string> = new Set(['helicopter-money']);

export function gameInfo(module: GameModule<unknown>): GameInfo {
  const { definition, meta } = module;
  const seconds = Math.ceil(definition.maxTicks / definition.tickRate);
  return {
    id: definition.id,
    title: meta.title,
    tagline: meta.tagline,
    howTo: meta.howToPlay,
    gesture: (GESTURES[definition.id] ?? FALLBACK_GESTURE).touch,
    gestureDesk: (GESTURES[definition.id] ?? FALLBACK_GESTURE).desk,
    startTap: START_TAPS.has(definition.id),
    duration: `Up to ${seconds} s`,
    maxScore: definition.maxScore,
  };
}

export function createCatalog(deps: CatalogDeps): GameCatalog {
  const infos = deps.games.map(gameInfo);
  return {
    list: () => Promise.resolve(infos),
    today: (day: Day) => Promise.resolve().then(() => gameInfo(deps.gameForDay(dayNumber(day)))),
  };
}
