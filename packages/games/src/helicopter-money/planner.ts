import { helicopterMoneyGame, MARK_CENTERED, MARK_OFF_CENTER, MARK_PENDING, type HeliState } from "./rules";
import {
  CRASH_NONE,
  FP,
  START_Y,
  WALL_COUNT,
  crashCauseAt,
  fly,
  isCentered,
  isCleared,
  isPastMiddle,
} from "./rules-world";

// What the planner tracks between two ticks: the same fields the rules use to fly and score.
export interface Probe {
  readonly f: number;
  readonly y: number;
  readonly vy: number;
  readonly wall: number;
  readonly mark: number;
}

export interface PlanOptions {
  readonly horizon: number;
  readonly strict: boolean;
  readonly budget: number;
  // When true, the first tap may come later than the root tick.
  readonly mayWait?: boolean;
  // Ticks of slack kept after each planned tap, so a late tap still survives.
  readonly margin?: number;
}

interface Expansion {
  readonly reached: boolean;
  readonly children: readonly Probe[];
}

const MIN_GAP = helicopterMoneyGame.minEventGapTicks;
const MAX_DELAY = 120;
// Tapping this far below the target keeps the rotor bounce centered on it.
const TAP_OFFSET = 24 * FP;

export function probeOf(state: HeliState): Probe {
  return { f: state.flightTicks, y: state.y, vy: state.vy, wall: state.nextWall, mark: state.centerMark };
}

// One flight tick, as the rules play it. Null on a crash, or on an off-center pass in strict mode.
export function advance(p: Probe, tapped: boolean, heights: readonly number[], strict: boolean): Probe | null {
  const body = fly(p, tapped);
  const f = p.f + 1;
  if (crashCauseAt(body.y, f, p.wall, heights) !== CRASH_NONE) return null;
  if (p.wall >= WALL_COUNT) return { f, y: body.y, vy: body.vy, wall: p.wall, mark: p.mark };
  let mark = p.mark;
  if (mark === MARK_PENDING && isPastMiddle(p.wall, f)) {
    const centered = isCentered(body.y, heights[p.wall]!);
    if (strict && !centered) return null;
    mark = centered ? MARK_CENTERED : MARK_OFF_CENTER;
  }
  if (isCleared(p.wall, f)) return { f, y: body.y, vy: body.vy, wall: p.wall + 1, mark: MARK_PENDING };
  return { f, y: body.y, vy: body.vy, wall: p.wall, mark };
}

function aimOf(p: Probe, heights: readonly number[]): number {
  const target = p.mark === MARK_PENDING ? p.wall : p.wall + 1;
  return (heights[target] ?? START_Y) * FP + TAP_OFFSET;
}

// Taps now, then lists every safe moment for the next tap, best guess first.
function expand(node: Probe, heights: readonly number[], options: PlanOptions): Expansion {
  const trajectory: Probe[] = [];
  let p = advance(node, true, heights, options.strict);
  for (let delay = 1; p !== null && delay <= MAX_DELAY; delay++) {
    if (p.f >= options.horizon) return { reached: true, children: [] };
    trajectory.push(p);
    p = advance(p, false, heights, options.strict);
  }
  // trajectory[i] is the probe i + 1 ticks after the tap: a next tap there is a delay of i + 1.
  const children = trajectory.slice(MIN_GAP - 1, trajectory.length - (options.margin ?? 0));
  const distance = (c: Probe): number => Math.abs(c.y - aimOf(c, heights));
  return { reached: false, children: children.sort((a, b) => distance(a) - distance(b)) };
}

// Depth-first search over tap times. Returns the flight ticks at which to tap, or null.
export function planTaps(root: Probe, heights: readonly number[], options: PlanOptions): readonly number[] | null {
  const failed = new Set<string>();
  let budget = options.budget;
  const search = (node: Probe): number[] | null => {
    const key = `${node.f}:${node.y}:${node.vy}:${node.mark}`;
    if (budget <= 0 || failed.has(key)) return null;
    budget -= 1;
    const expansion = expand(node, heights, options);
    if (expansion.reached) return [node.f];
    for (const child of expansion.children) {
      const rest = search(child);
      if (rest !== null) return [node.f, ...rest];
    }
    if (budget > 0) failed.add(key);
    return null;
  };
  if (options.mayWait !== true) return search(root);
  let p: Probe | null = root;
  for (let wait = 0; p !== null && wait <= MAX_DELAY && budget > 0; wait++) {
    if (p.f >= options.horizon) return [];
    const taps = search(p);
    if (taps !== null) return taps;
    p = advance(p, false, heights, options.strict);
  }
  return null;
}
