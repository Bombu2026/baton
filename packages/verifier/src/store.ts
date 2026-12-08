import { serializeReplay, sha256, toHex, utf8, type Replay } from "@baton/engine";

export interface StoredReplay {
  readonly id: string;
  readonly height: number;
  readonly replay: unknown;
}

export interface ReplayStore {
  publish(replay: Replay): Promise<StoredReplay>;
  list(day: number): Promise<readonly StoredReplay[]>;
}

interface StoreRecord {
  readonly day: number;
  readonly stored: StoredReplay;
}

/** The id of a run: the SHA-256 of its canonical text, which is also the only text a parser accepts. */
export function replayId(replay: Replay): string {
  return toHex(sha256(utf8(serializeReplay(replay))));
}

// In-memory stand-in for the mailbox: the id is the SHA-256 of the canonical text and the
// height is the arrival rank, like a block height that never ties.
export class MemoryStore implements ReplayStore {
  #records: readonly StoreRecord[] = [];

  publish(replay: Replay): Promise<StoredReplay> {
    const text = serializeReplay(replay);
    const id = replayId(replay);
    const existing = this.#records.find((r) => r.stored.id === id);
    if (existing !== undefined) return Promise.resolve(existing.stored);
    const stored: StoredReplay = Object.freeze({ id, height: this.#records.length, replay: text });
    this.#records = [...this.#records, { day: replay.day, stored }];
    return Promise.resolve(stored);
  }

  list(day: number): Promise<readonly StoredReplay[]> {
    return Promise.resolve(this.#records.filter((r) => r.day === day).map((r) => r.stored));
  }
}
