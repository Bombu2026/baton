import { buildReplay, serializeReplay } from '@baton/engine';
import { passTheBaton } from '@baton/games/pass-the-baton';
import { botShift, DAY } from '../test-support';

/** The canonical text of a bot shift of Pass the Baton, as the browser files it. */
export function runText(playerKey: string, style: 'perfect' | 'noisy' = 'noisy', day = DAY): string {
  return serializeReplay(buildReplay(passTheBaton, day, playerKey, botShift(playerKey, style, day)));
}
