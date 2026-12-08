import { el } from '../dom';
import type { GameId, GameInfo } from '../services/types';

// Dev server only: app.ts loads this module behind import.meta.env.DEV, so the build drops it.

export function gamePicker(games: readonly GameInfo[], scheduled: GameId, onPick: (id: GameId) => void): HTMLElement {
  const select = el(
    'select',
    { id: 'dev-game', class: 'dev-select' },
    games.map((game) =>
      el('option', { value: game.id, selected: game.id === scheduled }, [game.id === scheduled ? `${game.title} (today)` : game.title]),
    ),
  );
  select.addEventListener('change', () => onPick(select.value));
  return el('div', { class: 'dev-pick' }, [el('label', { for: 'dev-game' }, ['Dev game']), select]);
}
