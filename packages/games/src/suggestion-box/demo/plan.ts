// A scripted shift for the bench: the robot drags like a hand (a growing preview, then a
// release) and mixes clean, rim, miss and timeout throws. Deterministic for a given seed.

import { sha256, utf8, type InputEvent } from "@baton/engine";
import type { AimPreview } from "../aim";
import { perfectThrow } from "../bot";
import { AIM_MAX, OUTCOME_MISS, OUTCOME_RIM, resolveShot, type Couple } from "../rules-physics";
import { CODE_THROW, currentCouple, MIN_AIM_TICKS, PHASE_AIM, suggestionBoxGame as game, type SuggestionState } from "../rules";

export type Kind = "clean" | "rim" | "wide" | "short" | "timeout";
export const MIXED: readonly Kind[] = ["clean", "clean", "clean", "clean", "clean", "rim", "wide", "clean", "timeout", "clean", "short", "clean"];
export const PERFECT: readonly Kind[] = Array.from({ length: 12 }, () => "clean");

const DRAG_TICKS = 36;
const THINK_TICKS = MIN_AIM_TICKS + 44;

export interface Timeline {
  readonly states: readonly SuggestionState[];
  readonly aims: readonly (AimPreview | null)[];
  readonly events: readonly InputEvent[];
}

function aimFor(couple: Couple, kind: Kind): { readonly aim: number; readonly power: number } {
  const best = perfectThrow(couple);
  if (kind === "clean") return best;
  if (kind === "short") return { aim: best.aim, power: Math.max(0, best.power - 90) };
  const wanted = kind === "rim" ? OUTCOME_RIM : OUTCOME_MISS;
  for (let d = 1; d < AIM_MAX; d++) {
    for (const aim of [best.aim + d, best.aim - d]) {
      const shot = resolveShot(couple, aim, best.power);
      if (shot.outcome === wanted && (kind === "rim" || Math.abs(shot.offset) > 34 * 256)) return { aim, power: best.power };
    }
  }
  return best;
}

const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export function playScript(seedLabel: string, kinds: readonly Kind[]): Timeline {
  const seed = sha256(utf8(`suggestion-box/bench/${seedLabel}`));
  let s = game.init(seed);
  const states: SuggestionState[] = [s];
  const aims: (AimPreview | null)[] = [null];
  const events: InputEvent[] = [];
  while (!game.isOver(s)) {
    const kind = kinds[s.throwIndex] ?? "clean";
    let fire: InputEvent[] = [];
    let preview: AimPreview | null = null;
    if (s.phase === PHASE_AIM && kind !== "timeout") {
      const target = aimFor(currentCouple(s), kind);
      const since = s.tick - s.phaseTick;
      const start = THINK_TICKS - DRAG_TICKS;
      if (since === THINK_TICKS) fire = [{ tick: s.tick, code: CODE_THROW, x: target.aim, y: target.power }];
      else if (since >= start && since < THINK_TICKS) {
        const k = easeOut((since - start) / (DRAG_TICKS - 6));
        preview = { aim: Math.round(target.aim * k), power: Math.max(16, Math.round(target.power * k)) };
      }
    }
    events.push(...fire);
    s = game.step(s, fire);
    states.push(s);
    aims.push(preview);
  }
  return { states, aims, events };
}
