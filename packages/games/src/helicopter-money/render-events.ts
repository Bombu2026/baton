// What the player should feel between two successive ticks. Pure: compares two states and
// lists the moments, so the same run always gives the same feedback.

import { MARK_CENTERED, MARK_PENDING, PHASE_CRASHED, PHASE_READY, PHASE_TIME_UP, type HeliState } from "./rules";
import { FP } from "./rules-world";
import { contactOf, secondsLeft, wasCentered, type Contact } from "./render-view";

export const HURRY_SECONDS = 10;

export type HeliEvent =
  | { readonly kind: "tap"; readonly y: number; readonly first: boolean; readonly count: number }
  | { readonly kind: "autostart"; readonly y: number }
  | { readonly kind: "sample"; readonly wall: number; readonly centered: boolean; readonly y: number; readonly center: number }
  | { readonly kind: "pass"; readonly wall: number; readonly points: number; readonly centered: boolean; readonly y: number; readonly passes: number }
  | { readonly kind: "crash"; readonly contact: Contact; readonly y: number }
  | { readonly kind: "timeup"; readonly passes: number; readonly centered: number; readonly y: number }
  | { readonly kind: "second"; readonly left: number };

export function detectHeli(previous: HeliState, next: HeliState): readonly HeliEvent[] {
  const out: HeliEvent[] = [];
  const y = next.y / FP;
  if (next.taps > previous.taps) out.push({ kind: "tap", y, first: previous.taps === 0, count: next.taps });
  else if (previous.phase === PHASE_READY && next.phase !== PHASE_READY) out.push({ kind: "autostart", y });
  if (previous.centerMark === MARK_PENDING && next.centerMark !== MARK_PENDING && next.nextWall === previous.nextWall) {
    const center = next.heights[next.nextWall] ?? y;
    out.push({ kind: "sample", wall: next.nextWall, centered: next.centerMark === MARK_CENTERED, y, center });
  }
  if (next.passes > previous.passes) {
    out.push({ kind: "pass", wall: previous.nextWall, points: next.lastPassPoints, centered: wasCentered(next), y, passes: next.passes });
  }
  if (next.phase === PHASE_CRASHED && previous.phase !== PHASE_CRASHED) out.push({ kind: "crash", contact: contactOf(previous, next), y });
  if (next.phase === PHASE_TIME_UP && previous.phase !== PHASE_TIME_UP) out.push({ kind: "timeup", passes: next.passes, centered: next.centered, y });
  const left = secondsLeft(next);
  if (previous.phase !== PHASE_READY && left !== secondsLeft(previous) && left > 0 && left <= HURRY_SECONDS) out.push({ kind: "second", left });
  return out;
}
