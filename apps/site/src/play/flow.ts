import type { GameId, IdentityState, LeaderboardEntry, LinkScope, PlayResult } from '../services/types';

// What the stage needs from the services, in the words of the player's path: play right away,
// optionally give a wallet, keep playing. ./services-flow.ts adapts the session to this shape.

export interface PlayRequest {
  readonly game: GameId;
  /** False when the dev picker chose a game off the calendar: the run is a test shift. */
  readonly scheduled: boolean;
  readonly signal?: AbortSignal;
  /** Called once the game listens on its canvas, before its first tick. */
  readonly onStart?: (canvas: HTMLCanvasElement) => void;
  /** Every display frame, with the latest state. */
  readonly onFrame?: (state: unknown, tick: number) => void;
}

export type { Placement } from '../board/standing';

export type LinkResult =
  | { readonly ok: true; readonly wallet: string; readonly scope: LinkScope }
  | { readonly ok: false; readonly message: string };

export interface PlayFlow {
  /** Reads the identity once, at start. Until it resolves the player is a guest. */
  ready(): Promise<void>;
  /** The wallet today's runs of this browser count for, or null while they are guest runs. */
  wallet(): string | null;
  /** False on a browser that cannot sign a link: scores are played but never saved there. */
  canSave(): boolean;
  /** The address a board row shows, or null for a guest row. */
  shownWallet(entry: LeaderboardEntry): string | null;
  play(container: HTMLElement, request: PlayRequest): Promise<PlayResult>;
  /** Remembers the wallet. Today's runs, the one just played included, count for it when the day allows. */
  link(address: string): Promise<LinkResult>;
  unlink(): Promise<void>;
}

export type { IdentityState };
