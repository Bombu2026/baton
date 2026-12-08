import { sharedAudioBus } from '@baton/engine';
import { el, prefersReducedMotion } from '../dom';
import { truncateKey } from '../lib/format';
import type { Placement, PlayFlow } from '../play/flow';
import { canvasFontsReady } from '../play/fonts';
import { canStart, holdsScroll, spaceStarts, type FrameState, type KeyPress } from '../play/keys';
import { livePreview, prepareLayers, type Preview } from '../play/preview';
import type { GameInfo, LinkScope, PlayResult, Publisher } from '../services/types';
import { errorView, readyView, resultView, type RankState, type View } from './game-views';
import { publishLine } from './publish-line';

// The game frame. It shows today's game alive behind one invitation: the first tap, click or Space
// starts the run at once, and for a game whose first move is a tap, that same tap plays it. The
// game plays its own ending (the fall, the stamp, the cheer), then the frame shows the result:
// the score, the place and one optional field to save it. A tap anywhere else starts the next run.

export interface GamePanelDeps {
  readonly flow: PlayFlow;
  /** Called once a run is filed: refreshes the board and says where the run sits on it. */
  readonly onFinished: (result: PlayResult) => Promise<Placement>;
  /** Called once a wallet is linked or dropped: refreshes the board and, given a run, places it. */
  readonly onWalletChange: (result: PlayResult | null) => Promise<Placement | null>;
  /** Dev only: sees every frame of a run. */
  readonly probe?: (state: unknown, tick: number) => void;
  /** Sends daily runs to Arweave on a network with a pot. Absent: nothing is said about publishing. */
  readonly publisher?: Publisher;
}

export interface GameChoice {
  readonly game: GameInfo;
  /** False when the dev picker chose a game off the calendar. */
  readonly scheduled: boolean;
}

export interface GamePanel {
  readonly node: HTMLElement;
  setGame(choice: GameChoice): void;
  isPlaying(): boolean;
  /** Brings the address field up in the frame, from the player's guest row on the board. */
  askAddress(): void;
}

// A thumb or the Space bar still down when a run ends must not start the next one.
const REPLAY_GUARD_MS = 700;
// While the result is read, the game's layers are painted again for the next run (see prepareLayers).
const PREPARE_AFTER_MS = 1600;

// The press that started the run, handed to a game whose first move is a tap (see GameInfo.startTap).
function handOverStartTap(canvas: HTMLCanvasElement): void {
  canvas.dispatchEvent(new PointerEvent('pointerdown', { button: 0, buttons: 1, isPrimary: true, bubbles: true, cancelable: true }));
}

/** What the player needs to know after giving an address, when it does not apply right away. */
export function linkNote(scope: LinkScope, today: string | null, given: string): string | undefined {
  if (scope === 'next-runs') return 'Your next runs go on the board.';
  if (scope !== 'tomorrow') return undefined;
  return today === null || today === given ? 'It counts from tomorrow.' : `It counts from tomorrow. Today stays with ${truncateKey(today)}.`;
}

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, button, a, [contenteditable]') !== null);

const pressOf = (event: KeyboardEvent): KeyPress => ({
  key: event.key,
  repeat: event.repeat,
  modified: event.altKey || event.ctrlKey || event.metaKey,
  typing: isTyping(event.target),
});

function bringIntoView(node: HTMLElement): void {
  const rect = node.getBoundingClientRect();
  if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
  node.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

export function gamePanel(deps: GamePanelDeps): GamePanel {
  // session.play replaces the children of the canvas host, so the layers live in a sibling.
  const canvasHost = el('div', { class: 'stage-canvas' });
  const hit = el('button', { type: 'button', class: 'stage-hit', 'aria-label': 'Loading the game' });
  const content = el('div', { class: 'stage-content' }, [el('p', { class: 'stage-loading' }, ['Loading…'])]);
  const layer = el('div', { class: 'stage-layer' }, [hit, content]);
  const stage = el('div', { class: 'stage' }, [canvasHost, layer]);
  const node = el('section', { id: 'game', class: 'stage-wrap', 'aria-label': "Today's game" }, [stage]);

  let choice: GameChoice | null = null;
  let state: FrameState = 'idle';
  let armedAt = 0;
  let lastResult: PlayResult | null = null;
  let preview: Preview | null = null;
  let previewCanvas: HTMLCanvasElement | null = null;
  let saveInput: HTMLInputElement | null = null;
  // The publish line of the result on screen follows the publisher until the view is replaced.
  let stopPublication: (() => void) | null = null;

  // During a run the layer is out of reach: no click, no focus, no key can activate the
  // invitation again. It comes back with the result.
  const lockLayer = (locked: boolean): void => {
    layer.inert = locked;
  };

  const show = (view: View): void => {
    stopPublication?.();
    stopPublication = null;
    lockLayer(false);
    content.replaceChildren(view.node);
    layer.classList.remove('is-visible');
    requestAnimationFrame(() => layer.classList.add('is-visible'));
    view.focus?.focus({ preventScroll: true });
  };

  const stopPreview = (): void => {
    preview?.stop();
    preview = null;
  };

  // The game's own renderer, idle, behind the invitation. It waits for the canvas fonts, so no
  // fallback text gets baked into the game's cached layers.
  const showPreview = (): void => {
    stopPreview();
    const canvas = previewCanvas;
    const game = choice?.game.id;
    if (canvas === null || game === undefined) return;
    void canvasFontsReady().then(() => {
      if (previewCanvas !== canvas || state !== 'ready' || preview !== null) return;
      preview = livePreview(canvas, game, { animate: !prefersReducedMotion() });
    });
  };

  const ready = (editing = false): void => {
    if (choice === null) return;
    state = 'ready';
    stage.className = 'stage is-ready';
    hit.setAttribute('aria-label', `Play ${choice.game.title}`);
    previewCanvas = el('canvas', { 'aria-hidden': 'true' });
    canvasHost.replaceChildren(previewCanvas);
    showPreview();
    show(
      readyView({
        game: choice.game,
        eyebrow: choice.scheduled ? "Today's game" : 'Dev · off the calendar',
        wallet: deps.flow.wallet(),
        canSave: deps.flow.canSave(),
        editing,
        onSave: async (address) => {
          const outcome = await deps.flow.link(address);
          if (!outcome.ok) return outcome.message;
          void deps.onWalletChange(null);
          ready();
          return null;
        },
        onChangeWallet: () => editWallet(),
      }),
    );
  };

  const placeResult = (view: { setRank(state: RankState): void }, pending: Promise<Placement | null>): void => {
    pending.then(
      (placement) => view.setRank(placement === null ? { kind: 'failed' } : { kind: 'placed', placement }),
      () => view.setRank({ kind: 'failed' }),
    );
  };

  interface ResultShow {
    /** The run just ended: its score counts up. */
    readonly fresh?: boolean;
    readonly editing?: boolean;
    readonly placement?: Promise<Placement | null>;
    readonly note?: string;
  }

  // Daily runs kept in this browser go to Arweave: their line says how far they got.
  const publication = (result: PlayResult): { readonly node: HTMLElement; stop(): void } | null => {
    const publisher = deps.publisher;
    if (publisher === undefined || !publisher.enabled || result.runId === null || result.mode === 'test') return null;
    return publishLine(publisher, result.runId);
  };

  const showResult = (result: PlayResult, options: ResultShow = {}): void => {
    lastResult = result;
    const line = publication(result);
    const view = resultView({
      result,
      wallet: deps.flow.wallet(),
      canSave: deps.flow.canSave(),
      editing: options.editing ?? false,
      ...(options.note === undefined ? {} : { note: options.note }),
      ...(options.fresh === true ? { count: { sound: sharedAudioBus(), animate: !prefersReducedMotion() } } : {}),
      ...(line === null ? {} : { publication: line.node }),
      onSave: async (address) => {
        const outcome = await deps.flow.link(address);
        if (!outcome.ok) return outcome.message;
        const note = linkNote(outcome.scope, deps.flow.wallet(), outcome.wallet);
        showResult(result, { placement: deps.onWalletChange(result), ...(note === undefined ? {} : { note }) });
        return null;
      },
      onChangeWallet: () => editWallet(),
    });
    show(view);
    stopPublication = line === null ? null : () => line.stop();
    saveInput = view.input;
    placeResult(view, options.placement ?? deps.onFinished(result));
  };

  const finish = (result: PlayResult): void => {
    state = 'result';
    armedAt = performance.now() + REPLAY_GUARD_MS;
    stage.className = 'stage is-result is-arming';
    window.setTimeout(() => stage.classList.remove('is-arming'), REPLAY_GUARD_MS);
    hit.setAttribute('aria-label', 'Play again');
    showResult(result, { fresh: true });
    const game = choice?.game.id;
    const box = stage.getBoundingClientRect();
    if (game === undefined) return;
    window.setTimeout(() => {
      if (state === 'result') prepareLayers(game, { width: box.width, height: box.height });
    }, PREPARE_AFTER_MS);
  };

  // "Change": the remembered wallet is dropped and the field comes back, empty. Today's link
  // stays with the services: a new address counts from tomorrow.
  const editWallet = (): void => {
    const shown = state === 'result' ? lastResult : null;
    const dropped = deps.flow
      .unlink()
      .catch(() => undefined)
      .then(() => deps.onWalletChange(shown));
    if (shown !== null) showResult(shown, { editing: true, placement: dropped });
    else ready(true);
  };

  const start = (): void => {
    if (choice === null || !canStart(state, performance.now(), armedAt)) return;
    sharedAudioBus().unlock();
    const played = choice;
    state = 'playing';
    hit.blur();
    lockLayer(true);
    stopPreview();
    previewCanvas = null;
    stage.className = 'stage is-playing';
    content.replaceChildren();
    layer.classList.remove('is-visible');
    bringIntoView(stage);
    deps.flow
      .play(canvasHost, {
        game: played.game.id,
        scheduled: played.scheduled,
        ...(played.game.startTap ? { onStart: handOverStartTap } : {}),
        ...(deps.probe === undefined ? {} : { onFrame: deps.probe }),
      })
      .then(
        (result) => finish(result),
        (error: unknown) => {
          if (isAbort(error)) return;
          state = 'result';
          armedAt = performance.now() + REPLAY_GUARD_MS;
          stage.className = 'stage is-result';
          hit.setAttribute('aria-label', 'Try again');
          show(errorView(error));
        },
      );
  };

  // The press that starts a run lands on the frame-wide button under the layer's content.
  // Pointerdown, not click: the run starts as the finger touches the glass.
  hit.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    start();
  });
  hit.addEventListener('click', () => start());

  // Space anywhere on the page starts a run while the frame waits, unless the player is typing
  // or a control has focus (it gets the Space itself). During a run the keys go to the game,
  // and Space and the arrows do not scroll the page.
  window.addEventListener('keydown', (event) => {
    const press = pressOf(event);
    if (holdsScroll(state, press)) {
      event.preventDefault();
      return;
    }
    if (!spaceStarts(state, press)) return;
    event.preventDefault();
    start();
  });

  // An animated preview repaints at its own size every frame; a still one is painted again.
  new ResizeObserver(() => {
    if (state === 'ready' && prefersReducedMotion()) showPreview();
  }).observe(canvasHost);

  return {
    node,
    setGame(next) {
      choice = next;
      if (state === 'idle' || state === 'ready') ready();
    },
    isPlaying: () => state === 'playing',
    askAddress() {
      if (state === 'playing' || !deps.flow.canSave()) return;
      bringIntoView(stage);
      if (state === 'result' && saveInput !== null && saveInput.isConnected) saveInput.focus({ preventScroll: true });
      else if (state === 'ready') ready(true);
      else if (lastResult !== null) showResult(lastResult, { editing: true });
    },
  };
}
