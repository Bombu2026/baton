// The two endings, as closed-form functions of the time since the run ended, so a frame is the
// same whatever the frame rate: the crash (hit-stop, knock back, fall, bounce, the baton flying
// off and landing on the floor) and the time-up exit to the boardroom.

import { PHASE_CRASHED, type HeliState } from "./rules";
import { CRASH_CEILING, CRASH_FLOOR, PLAYER_X, WALL_COUNT } from "./rules-world";
import type { EndCardSpec } from "./render-card";
import type { CeoLook, ThrownBaton } from "./render-ceo";
import type { Contact, View } from "./render-view";

const ART = 3;
const FLOOR_STAND = 1662;
const BATON_FLOOR = 1742;
const HITSTOP_S = 0.1;
const GRAVITY_ART = 3600;
const HALF_G = GRAVITY_ART / 2;
/** Where the rotor hub sits from the CEO's box centre, art units. */
const HUB: readonly [number, number] = [-52, -88];

const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));

/** Time to fall from `y0` with vertical speed `vy` to `floor`. */
function landing(y0: number, vy: number, floor: number): number {
  return (-vy + Math.sqrt(Math.max(0, vy * vy + 4 * HALF_G * (floor - y0)))) / (2 * HALF_G);
}

// Hit-stop, knock back, a fall to the duct floor and one bounce.
export function crashCeo(contact: Contact, y0: number, ms: number, t: number): CeoLook {
  const x0 = PLAYER_X * ART;
  const start = y0 * ART;
  const base = { t, tapAge: Number.POSITIVE_INFINITY, vy: 0, expression: "dizzy" as const, rotorAngle: 0, rotorBlur: 0, mode: "crash" as const };
  const tau = ms / 1000 - HITSTOP_S;
  if (tau <= 0) return { ...base, x: x0, y: start, impact: 0.84 };
  const vx = contact.frontal ? -300 : -90;
  const vy = contact.cause === CRASH_FLOOR ? -900 : contact.side < 0 ? 240 : -520;
  const x = x0 + (vx * (1 - Math.exp(-2.4 * tau))) / 2.4;
  const land = landing(start, vy, FLOOR_STAND);
  if (tau < land) return { ...base, x, y: start + vy * tau + HALF_G * tau * tau, roll: -0.9 * Math.sin((tau / land) * Math.PI) };
  const bounceV = -0.3 * (vy + GRAVITY_ART * land);
  const tb = tau - land;
  const hop = Math.max(0, -(bounceV * tb + HALF_G * tb * tb));
  const squash = tb < 0.12 ? 1 - 0.18 * Math.sin((tb / 0.12) * Math.PI) : 1;
  return { ...base, x, y: FLOOR_STAND - hop, impact: squash, dizzy: tb > 0.15 };
}

// The baton leaves his paw at the impact, tumbles up and back, and lands flat on the floor.
export function thrownBaton(contact: Contact, y0: number, ms: number, rotorAngle: number): ThrownBaton {
  const x0 = PLAYER_X * ART + HUB[0];
  const start = y0 * ART + HUB[1];
  const tau = ms / 1000 - HITSTOP_S;
  if (tau <= 0) return { x: x0, y: start, angle: rotorAngle, spin: 0, lying: false };
  const vx = contact.frontal ? -260 : -150;
  const vy = contact.cause === CRASH_CEILING ? 200 : -1150;
  const land = landing(start, vy, BATON_FLOOR);
  if (tau >= land) return { x: x0 + vx * land, y: BATON_FLOOR, angle: 0, spin: 0, lying: true };
  return { x: x0 + vx * tau, y: start + vy * tau + HALF_G * tau * tau, angle: rotorAngle - 15 * tau, spin: -15, lying: false };
}

export function timeUpCeo(flight: CeoLook, v: View, ms: number, t: number): CeoLook {
  const k = clamp01((ms - 450) / 800) ** 2;
  return {
    ...flight,
    rotorAngle: flight.rotorAngle + ms * 0.02,
    rotorBlur: 1,
    x: PLAYER_X * ART + 1150 * k,
    y: v.y * ART + Math.sin(t * 2.6) * 12 - 320 * k,
    vy: -4 * k,
    tapAge: 3,
    expression: "delighted",
  };
}

export function endCardOf(s: HeliState): EndCardSpec {
  const rows: readonly (readonly [string, string])[] = [
    ["Gaps cleared", `${s.passes}/${WALL_COUNT}`],
    ["Centered", `${s.centered}`],
    ["Flight time", `${Math.floor(s.flightTicks / 60)} s`],
  ];
  if (s.phase !== PHASE_CRASHED) {
    const badge = s.centered === WALL_COUNT ? "PERFECT" : s.passes === WALL_COUNT ? "FULL DUCT" : null;
    return { title: "TIME UP", ribbon: { text: "BOARDROOM REACHED", tone: "mint" }, score: s.score, rows, badge, won: s.passes === WALL_COUNT };
  }
  const ribbon = s.crashCause === CRASH_CEILING ? "HIT THE CEILING" : s.crashCause === CRASH_FLOOR ? "HIT THE FLOOR" : "HIT A PARTITION";
  return { title: "SHIFT OVER", ribbon: { text: ribbon, tone: "coral" }, score: s.score, rows, badge: null, won: false };
}
