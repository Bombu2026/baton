import type { GameSession, IdentityState, LeaderboardEntry } from '../services/types';
import type { LinkResult, PlayFlow } from './flow';

const SAVE_FAILED = 'Saving failed. Try again.';

/** The wallet today's runs count for: the day's link first, then the remembered wallet. */
export function walletOf(state: IdentityState | null): string | null {
  if (state === null) return null;
  if (state.kind === 'simple') return state.wallet;
  if (state.kind === 'linked') return state.today ?? state.wallet;
  return state.today;
}

// In simple mode a run is filed under the address itself: the row's player is the wallet.
function shown(state: IdentityState | null, entry: LeaderboardEntry): string | null {
  if (entry.wallet !== null) return entry.wallet;
  return state?.kind === 'simple' && entry.mine ? entry.player : null;
}

export function servicesFlow(session: GameSession): PlayFlow {
  let state: IdentityState | null = null;
  let loading: Promise<void> | null = null;

  const refresh = (): Promise<void> =>
    session.identity().then((next) => {
      state = next;
    });

  return {
    ready() {
      loading ??= refresh().catch(() => undefined);
      return loading;
    },
    wallet: () => walletOf(state),
    canSave: () => state?.kind !== 'simple',
    shownWallet: (entry) => shown(state, entry),
    play(container, request) {
      return session.play(container, request.game, {
        mode: request.scheduled ? 'daily' : 'test',
        ...(request.signal === undefined ? {} : { signal: request.signal }),
        ...(request.onStart === undefined ? {} : { onStart: request.onStart }),
        ...(request.onFrame === undefined ? {} : { onFrame: request.onFrame }),
      });
    },
    async link(address): Promise<LinkResult> {
      try {
        const outcome = await session.linkWallet(address);
        state = outcome.state;
        return { ok: true, wallet: outcome.wallet, scope: outcome.scope };
      } catch (error: unknown) {
        return { ok: false, message: error instanceof Error ? error.message : SAVE_FAILED };
      }
    },
    async unlink() {
      state = await session.unlinkWallet();
    },
  };
}
