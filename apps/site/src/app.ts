import { sharedAudioBus } from '@baton/engine';
import { placementOf, rankedEntries, yesterdayWinner } from './board/standing';
import { boardPanel, type BoardRow } from './components/board-panel';
import { footLine } from './components/foot-line';
import { gamePanel } from './components/game-panel';
import { potCard } from './components/pot-card';
import { siteNav } from './components/site-nav';
import { soundToggle } from './components/sound-toggle';
import { story } from './components/story';
import { ticker } from './components/ticker';
import { BATON_MINT, NETWORK, POT_ADDRESS, POT_REFRESH_MS } from './config';
import { el } from './dom';
import { everySecond } from './lib/clock';
import { guardUnload } from './lib/unload-guard';
import { dayNumber, msUntilNextUtcMidnight, utcDay } from './lib/time';
import type { Placement, PlayFlow } from './play/flow';
import { servicesFlow } from './play/services-flow';
import { potQuery, watchPotBalance, type PotReading } from './pot/balance';
import { browserRemote, createServices, dailyCutoffMs, dailyOpen } from './services';
import type { DayBoard, GameId, GameInfo, PlayResult } from './services/types';

// With Arweave on, the board picks up other players' runs as blocks take them. The day reader
// keeps a read for a minute, so this never asks the gateways more often than that.
const BOARD_REFRESH_MS = 60_000;

const every = (callback: () => void, ms: number): (() => void) => {
  const handle = window.setInterval(callback, ms);
  return () => window.clearInterval(handle);
};

function boardRows(board: DayBoard, flow: PlayFlow): readonly BoardRow[] {
  return rankedEntries(board).map((entry) => ({ rank: entry.rank ?? 0, who: flow.shownWallet(entry), score: entry.score, mine: entry.mine }));
}

function heroPhoto(): HTMLElement {
  return el('div', { class: 'hero-photo', 'aria-hidden': 'true' }, [
    el('img', {
      src: 'img/hq-1200.webp',
      srcset: 'img/hq-1200.webp 1200w, img/hq-2400.webp 2400w',
      sizes: '100vw',
      alt: '',
      width: 2400,
      height: 429,
      fetchpriority: 'high',
      decoding: 'async',
    }),
  ]);
}

function vaultPrint(): HTMLElement {
  return el('figure', { class: 'meme-print print-hero' }, [
    el('img', {
      src: 'img/vault.webp',
      alt: 'Baton behind the bank counter, a teller badge on his chest, green coins stacked in front of the vault',
      width: 760,
      height: 707,
      decoding: 'async',
    }),
    el('figcaption', {}, ['Baton keeps the pot until the day ends.']),
  ]);
}

// Dev only: the state of the run on screen, for the headless driver that plays the games.
function devProbe(state: unknown, tick: number): void {
  (window as unknown as { __batonFrame?: { state: unknown; tick: number } }).__batonFrame = { state, tick };
}

export function startApp(root: HTMLElement): void {
  const services = createServices({ remote: browserRemote(NETWORK, { dev: import.meta.env.DEV, publish: import.meta.env.VITE_BATON_PUBLISH }) });
  guardUnload(window, () => services.publisher.busy());
  const flow = servicesFlow(services.session);
  // Created now, so the first gesture anywhere on the page unlocks the sound.
  const nav = siteNav(soundToggle(sharedAudioBus()));
  const pot = potCard(POT_ADDRESS, NETWORK.testBadge);
  const board = boardPanel(services.leaderboard.localOnly, () => game.askAddress());
  let day = utcDay(Date.now());
  let current: GameInfo | null = null;
  let scheduledNow = true;
  let override: GameId | null = null;

  // Daily runs rank on the day's board; test shifts of an off-calendar game on its practice board.
  const boardOf = (boardDay: string, gameId: GameId, practice: boolean): Promise<DayBoard> =>
    practice ? services.leaderboard.practice(boardDay, gameId) : services.leaderboard.list(boardDay, gameId);

  // Only the latest request may paint the board: a slow replay of an older game must not win.
  let boardRequest = 0;
  const showBoard = (pending: Promise<DayBoard>, quiet = false): Promise<DayBoard> => {
    const request = ++boardRequest;
    if (!quiet) board.loading();
    pending.then(
      (result) => {
        if (request !== boardRequest) return;
        board.show(boardRows(result, flow), quiet);
        board.setSource(result.source ?? 'local');
      },
      () => {
        if (request === boardRequest) board.failed();
      },
    );
    return pending;
  };
  const refreshCurrent = (quiet = false): Promise<DayBoard> | null =>
    current === null ? null : showBoard(boardOf(day, current.id, !scheduledNow), quiet);

  const onFinished = async (result: PlayResult): Promise<Placement> => {
    const onScreen = current?.id === result.game && result.day === day;
    const pending = boardOf(result.day, result.game, !scheduledNow);
    const settled = await (onScreen ? showBoard(pending) : pending);
    return placementOf(settled, result, flow.shownWallet);
  };

  const onWalletChange = async (result: PlayResult | null): Promise<Placement | null> => {
    const pending = refreshCurrent();
    if (pending === null || result === null) return null;
    return placementOf(await pending, result, flow.shownWallet);
  };

  const game = gamePanel({ flow, onFinished, onWalletChange, publisher: services.publisher, ...(import.meta.env.DEV ? { probe: devProbe } : {}) });

  const load = async (): Promise<void> => {
    const [games, scheduled] = await Promise.all([services.catalog.list(), services.catalog.today(day), flow.ready()]);
    const chosen = games.find((candidate) => candidate.id === override) ?? scheduled;
    current = chosen;
    scheduledNow = chosen.id === scheduled.id;
    board.setCanSave(flow.canSave());
    game.setGame({ game: chosen, scheduled: scheduledNow });
    board.setGameTitle(scheduledNow ? `Today · ${chosen.title}` : `Practice · ${chosen.title}`);
    refreshCurrent();
    yesterdayWinner(services.leaderboard, day).then(board.setYesterday, () => board.setYesterday(null));
  };
  const reload = (): void => {
    load().catch(() => board.failed());
  };

  root.replaceChildren(
    el('div', { class: 'page' }, [
      el('div', { class: 'top' }, [
        heroPhoto(),
        nav.node,
        el('main', { id: 'main', class: 'arena' }, [
          el('h1', { class: 'sr-only' }, ['Baton Daily: one game a day, the top score takes the pot']),
          game.node,
          el('div', { class: 'arena-side' }, [pot.node, vaultPrint()]),
          board.node,
        ]),
        ticker(),
      ]),
      story(),
      footLine(BATON_MINT),
    ]),
  );

  const tick = (now: number): void => {
    const open = dailyOpen(now);
    const remaining = open ? dailyCutoffMs(dayNumber(utcDay(now))) - now : msUntilNextUtcMidnight(now);
    pot.setRemaining(remaining, open);
    nav.setRemaining(remaining);
  };
  everySecond((now) => {
    tick(now);
    const today = utcDay(now);
    if (today === day || game.isPlaying()) return;
    day = today;
    reload();
  });
  tick(Date.now());
  watchPotBalance({
    query: potQuery(NETWORK),
    fetch: (url, init) => window.fetch(url, init),
    intervalMs: POT_REFRESH_MS,
    every,
    onReading: (reading: PotReading) => {
      pot.setPot(reading);
      nav.setPot(reading);
    },
  });
  reload();
  if (!services.leaderboard.localOnly) {
    every(() => {
      if (document.visibilityState === 'visible' && !game.isPlaying()) refreshCurrent(true);
    }, BOARD_REFRESH_MS);
  }

  if (import.meta.env.DEV) {
    void import('./dev/game-picker').then(async ({ gamePicker }) => {
      const [games, scheduled] = await Promise.all([services.catalog.list(), services.catalog.today(day)]);
      document.body.append(
        gamePicker(games, scheduled.id, (id) => {
          override = id;
          reload();
        }),
      );
    });
  }
}
