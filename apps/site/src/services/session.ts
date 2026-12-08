import { dayFromUnixSeconds, daySeed, parsePubkey, playerSeed, runGame, type FrameClock, type GameModule, type GameRegistry, type RunResult } from '@baton/engine';
import { dayFromNumber } from '../lib/time';
import { mountGameCanvas } from '../play/stage';
import { acceptsDailyRun, DAILY_CUTOFF_UTC } from './cutoff';
import { checkRun, fileRun, type FiledRun, type FilingDeps } from './filing';
import type { Identity, PlayerKey } from './identity';
import type { LocalReplayStore } from './local-store';
import { pubkeyMessage } from './messages';
import type { GameId, GameSession, PlayMode, PlayOptions, PlayResult, RunSummary } from './types';
import { verdictOf } from './verdict';

export interface SessionDeps extends FilingDeps {
  /** Where test shifts go. `store` keeps the daily runs only. */
  readonly practiceStore: Pick<LocalReplayStore, 'file'>;
  readonly gameForDay: (day: number) => GameId;
  /** The current version of a game: what a test shift of a game other than the day's plays. */
  readonly getGame: (id: GameId) => GameModule<unknown> | undefined;
  /** The engine the calendar pins on a day. Absent: `getGame`. */
  readonly pinnedGame?: (day: number) => GameModule<unknown>;
  /** The registry a day's runs are checked with. Absent: `registry`. */
  readonly registryForDay?: (day: number) => GameRegistry;
  readonly now: () => number;
  /** The guest key of this browser, its remembered wallet and its links. */
  readonly identity: Identity;
  /** Tests drive frames by hand and draw on a stand-in canvas. The browser uses the defaults. */
  readonly clock?: FrameClock;
  readonly mountCanvas?: (container: HTMLElement, label: string) => HTMLCanvasElement;
  /** How a run ended, from its final state. Display only. */
  readonly summarize?: (gameId: GameId, state: unknown) => RunSummary | null;
  /** False once daily runs also go to Arweave. Defaults to true. */
  readonly localOnly?: boolean;
}

const MS_PER_SECOND = 1000;

interface FrameReporter {
  readonly onFrame: (state: unknown, tick: number) => void;
  /** The state of the latest frame: the final one once the run is over. */
  readonly last: () => unknown;
}

function frameReporter(module: GameModule<unknown>, options: PlayOptions): FrameReporter {
  let last = 0;
  let latest: unknown = null;
  const onFrame = (state: unknown, tick: number): void => {
    latest = state;
    options.onFrame?.(state, tick);
    const score = module.definition.score(state);
    if (score === last) return;
    last = score;
    options.onScore?.(score);
  };
  return { onFrame, last: () => latest };
}

function checkDailyShift(deps: SessionDeps, module: GameModule<unknown>, day: number, nowMs: number): void {
  if (!acceptsDailyRun(day, nowMs)) {
    throw new Error(`The daily shift closed at ${DAILY_CUTOFF_UTC} UTC. Come back after 00:00 UTC, or play a test shift.`);
  }
  if (deps.gameForDay(day) !== module.definition.id) {
    throw new Error(`${module.meta.title} is not today's game. Play it as a test shift.`);
  }
}

// Test shifts are always filed on the practice board. Daily shifts are filed once the browser can
// be registered: always with a guest key, and in simple mode only under a given address.
function keep(deps: SessionDeps, module: GameModule<unknown>, day: number, me: PlayerKey, run: RunResult, mode: PlayMode): Promise<FiledRun> {
  if (mode === 'test') return fileRun(module, day, me.key, run, { ...deps, store: deps.practiceStore });
  if (!me.registered) return Promise.resolve(checkRun(module, day, me.key, run, deps));
  return fileRun(module, day, me.key, run, deps, acceptsDailyRun(day, deps.now()));
}

// The day's game plays on the engine the calendar pins, test shift or not, so the verifier ranks it with
// the very rules it ran. Any other game plays on its current version.
function moduleOf(deps: SessionDeps, gameId: GameId, day: number): GameModule<unknown> | undefined {
  return deps.pinnedGame !== undefined && deps.gameForDay(day) === gameId ? deps.pinnedGame(day) : deps.getGame(gameId);
}

async function play(base: SessionDeps, container: HTMLElement, gameId: GameId, options: PlayOptions): Promise<PlayResult> {
  // The day is fixed when the shift starts, so a run that crosses midnight keeps its seed.
  const startMs = base.now();
  const day = dayFromUnixSeconds(startMs / MS_PER_SECOND);
  const deps = { ...base, registry: base.registryForDay?.(day) ?? base.registry };
  const module = moduleOf(deps, gameId, day);
  if (module === undefined) throw new Error(`Unknown game "${gameId}". It is not registered on this site.`);
  const mode = options.mode ?? 'daily';
  if (mode === 'daily') checkDailyShift(deps, module, day, startMs);
  const me = await deps.identity.player();
  const key = parsePubkey(me.key);
  if (!key.ok) throw new Error(pubkeyMessage(key.error));
  const seed = playerSeed(daySeed(day, deps.appSalt), key.value);
  const mount = deps.mountCanvas ?? mountGameCanvas;
  const canvas = mount(container, `${module.meta.title}. ${module.meta.howToPlay[0] ?? ''}`);
  const frames = frameReporter(module, options);
  const running = runGame(module, canvas, seed, {
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(deps.clock === undefined ? {} : { clock: deps.clock }),
    onFrame: frames.onFrame,
  });
  // runGame attaches the game's input before it returns: the start gesture can be handed over now.
  options.onStart?.(canvas);
  const run = await running;
  const filed = await keep(deps, module, day, me, run, mode);
  const wallet = filed.status === 'filed' ? await deps.identity.ensureToday(day) : null;
  const gameTitle = (id: string): string => deps.getGame(id)?.meta.title ?? id;
  const calendar = deps.gameForDay(day) === module.definition.id ? 'scheduled' : 'off-calendar';
  const summary = deps.summarize?.(module.definition.id, frames.last()) ?? null;
  return {
    game: module.definition.id,
    day: dayFromNumber(day),
    player: me.key,
    wallet,
    score: run.score,
    runId: filed.stored?.id ?? null,
    verdict: verdictOf(filed.replay, filed.verdict, gameTitle, calendar),
    replay: filed.text,
    mode,
    filing: filed.status,
    ...(filed.note === null ? {} : { filingNote: filed.note }),
    ...(summary === null ? {} : { summary }),
  };
}

export function createSession(deps: SessionDeps): GameSession {
  return {
    localOnly: deps.localOnly ?? true,
    identity: () => deps.identity.state(),
    linkWallet: (address) => deps.identity.link(address),
    unlinkWallet: () => deps.identity.unlink(),
    play: (container, gameId, options = {}) => play(deps, container, gameId, options),
  };
}
