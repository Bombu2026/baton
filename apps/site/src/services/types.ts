// Integration seams. Screens depend on these interfaces only; ./index.ts wires the implementations.

export type GameId = string;

/** UTC calendar day, `YYYY-MM-DD`. */
export type Day = string;

export interface GameInfo {
  readonly id: GameId;
  readonly title: string;
  readonly tagline: string;
  readonly howTo: readonly string[];
  /** The gesture the game expects, on a touch screen. */
  readonly gesture: string;
  /** The same with a mouse and keys. */
  readonly gestureDesk: string;
  /** The tap that starts a run is also the game's first move. */
  readonly startTap: boolean;
  readonly duration: string;
  readonly maxScore: number;
}

export interface GameCatalog {
  list(): Promise<readonly GameInfo[]>;
  today(day: Day): Promise<GameInfo>;
}

export type PlayMode = 'daily' | 'test';

export interface PlayOptions {
  readonly mode?: PlayMode;
  /** Live score for the score bar. The final score comes from the promise. */
  readonly onScore?: (score: number) => void;
  /** Called once the game listens on its canvas, before its first tick. */
  readonly onStart?: (canvas: HTMLCanvasElement) => void;
  /** Every display frame, with the latest state. Display and dev probes only. */
  readonly onFrame?: (state: unknown, tick: number) => void;
  /** Aborted when the player leaves the screen. The promise then rejects with an `AbortError` DOMException. */
  readonly signal?: AbortSignal;
}

/** Whether a run is of the game the calendar schedules for its day. Only `scheduled` runs can rank. */
export type CalendarStatus = 'scheduled' | 'off-calendar';

export type ReplayVerdict =
  | {
      readonly kind: 'valid';
      readonly game: GameId;
      readonly gameTitle: string;
      readonly dayLabel: string;
      readonly player: string;
      readonly score: number;
      readonly calendar?: CalendarStatus;
    }
  | {
      readonly kind: 'invalid';
      readonly reasons: readonly string[];
      readonly claimedScore: number | null;
      readonly replayedScore: number | null;
    }
  | {
      readonly kind: 'malformed';
      readonly reason: string;
    };

/**
 * `filed`: kept for its board. `rejected`: the replay failed, so it was not kept. `failed`: the
 * browser refused to keep it. `closed`: a daily run that ended after the cutoff, verified but not kept.
 * `unregistered`: simple mode before any address, verified but not kept (see `IdentityState`).
 */
export type FilingStatus = 'filed' | 'rejected' | 'failed' | 'closed' | 'unregistered';

/**
 * Who this browser plays as.
 * `guest`: an invisible guest key lives in this browser and no wallet is remembered.
 * `linked`: a wallet is remembered; every day this browser plays, its runs are linked to it.
 * `simple`: this browser has no Ed25519 in Web Crypto, so it cannot sign a link. Runs are played
 * and verified; daily runs are filed only once an address is given, and then under that address.
 */
export type IdentityState =
  | {
      readonly kind: 'guest';
      /** The public guest key runs are recorded under. Never a wallet. */
      readonly guest: string;
      /** The wallet today's runs of this guest count for, or null. A link signed for a day stays for that day. */
      readonly today: string | null;
    }
  | {
      readonly kind: 'linked';
      readonly guest: string;
      readonly wallet: string;
      readonly today: string | null;
    }
  | {
      readonly kind: 'simple';
      readonly wallet: string | null;
    };

/**
 * `today`: every run of today by this browser, the one just played included, counts for the wallet.
 * `tomorrow`: today is already linked to another wallet, or the daily shift is closed; the wallet
 * applies from the next day. `next-runs`: simple mode; the next runs are filed under the address.
 */
export type LinkScope = 'today' | 'tomorrow' | 'next-runs';

export interface LinkOutcome {
  /** The address as kept: trimmed and checked. */
  readonly wallet: string;
  readonly scope: LinkScope;
  readonly state: IdentityState;
}

/** How a run ended, in a few words: the game's own end card, now shown by the page. */
export interface RunSummary {
  readonly headline: string;
  readonly facts: readonly string[];
}

export interface PlayResult {
  readonly game: GameId;
  readonly day: Day;
  /**
   * The key the run is recorded under: the guest key of this browser. In simple mode, the address
   * once given, otherwise the practice stand-in.
   */
  readonly player: string;
  /** The wallet this run counts for, or null: a guest run, or a run that was not filed. */
  readonly wallet: string | null;
  readonly score: number;
  /** Id in the replay store. Null whenever the run was not filed (see `filing`). */
  readonly runId: string | null;
  readonly verdict: ReplayVerdict;
  /** The replay as canonical JSON, ready to paste into Verify. */
  readonly replay: string;
  /** Daily runs go to the day's board, test runs to the practice board. */
  readonly mode?: PlayMode;
  readonly filing?: FilingStatus;
  /** What went wrong while filing, or what filing had to repair, in words for the player. */
  readonly filingNote?: string;
  /** Why the run ended and a few facts of it, read from its final state. */
  readonly summary?: RunSummary;
}

export interface GameSession {
  /** True while runs stay in this browser because publishing is not open yet. */
  readonly localOnly: boolean;
  /** Reads, or at the first visit creates, the guest identity of this browser. Never asks anything. */
  identity(): Promise<IdentityState>;
  /**
   * Remembers `address` and links today's runs of this browser to it. The wallet signs nothing:
   * the guest key does. Rejects with a message for the player when the address is not a usable wallet.
   */
  linkWallet(address: string): Promise<LinkOutcome>;
  /** Forgets the remembered wallet. Today's link stays; the next days are guest runs until a new address. */
  unlinkWallet(): Promise<IdentityState>;
  /**
   * Runs one game inside `container`, the portrait stage already sized to the 360×640 frame.
   * Asks for no address. Resolves once the run is replayed, checked and filed.
   */
  play(container: HTMLElement, gameId: GameId, options?: PlayOptions): Promise<PlayResult>;
}

export type EntryStatus = 'verified' | 'pending' | 'diverged';

export interface LeaderboardEntry {
  /** Null when the run is excluded (replay diverged). */
  readonly rank: number | null;
  /** The key the run is recorded under: a guest key, never shown as a wallet. */
  readonly player: string;
  /** The wallet the run counts for that day, or null: shown as a guest, never paid. */
  readonly wallet: string | null;
  /** True for the runs of this browser. */
  readonly mine: boolean;
  /** True for the one run the pot would pay: the best valid run with a wallet. */
  readonly payable: boolean;
  readonly score: number;
  readonly status: EntryStatus;
  readonly runId: string | null;
}

export interface DayBoard {
  readonly game: GameId;
  readonly entries: readonly LeaderboardEntry[];
  /** Runs below the replayed top that were not replayed. */
  readonly unchecked: number;
}

export interface TokenAmount {
  readonly raw: bigint;
  readonly decimals: number;
}

export type PaymentState = 'paid' | 'pending' | 'rolled-over';
export type ReplayCheck = 'concordant' | 'divergent' | 'unchecked';

export interface ArchivedDay {
  readonly day: Day;
  readonly gameTitle: string;
  readonly winner: string | null;
  readonly score: number | null;
  readonly payout: TokenAmount | null;
  readonly payment: PaymentState;
  readonly replay: ReplayCheck;
}

export interface Leaderboard {
  /** True while the board only sees the runs filed in this browser. */
  readonly localOnly: boolean;
  /**
   * Ranks the daily runs of one day. Only the game the calendar schedules for that day can rank:
   * asking for another game returns its board empty.
   */
  list(day: Day, game?: GameId): Promise<DayBoard>;
  /** Ranks the test shifts of one game on one day. They never reach the daily board or the pot. */
  practice(day: Day, game: GameId): Promise<DayBoard>;
  archive(limit: number): Promise<readonly ArchivedDay[]>;
}

export interface ReplayVerifier {
  verify(json: string): Promise<ReplayVerdict>;
  /** The last run filed in this browser, as JSON, or null when there is none. */
  lastRun(): Promise<string | null>;
}

export type PotStatus =
  | { readonly kind: 'not-deployed' }
  | { readonly kind: 'live'; readonly potAddress: string; readonly tokenAccount: string };

export interface PotSnapshot {
  readonly mint: string;
  readonly decimals: number;
  readonly tokenProgram: string;
  readonly status: PotStatus;
  readonly balance: TokenAmount | null;
  readonly payoutHourUtc: number;
}

export interface PotInfo {
  get(): Promise<PotSnapshot>;
}

export interface Services {
  readonly catalog: GameCatalog;
  readonly session: GameSession;
  readonly leaderboard: Leaderboard;
  readonly verifier: ReplayVerifier;
  readonly pot: PotInfo;
}
