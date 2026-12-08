import { engineId, type GameModule } from "@baton/engine";

/** The game played on a slot of the calendar and the exact engine it is played with. */
export interface CalendarSlot {
  readonly game: string;
  readonly engine: string;
}

/** A day of the frozen calendar: the game played that day and the exact engine it is played with. */
export interface CalendarEntry extends CalendarSlot {
  readonly day: number;
}

/** From day `from` on, until the next cycle starts, the days loop over `slots` in order. */
export interface CalendarCycle {
  readonly from: number;
  readonly slots: readonly CalendarSlot[];
}

/** An engine the calendar may pin: its rules, and the same rules drawn for the site. */
export interface KeptEngine {
  readonly module: GameModule<unknown>;
  readonly hosted: GameModule<unknown>;
}

export type DaySchedule = (day: number) => GameModule<unknown>;

export interface Days {
  readonly gameForDay: DaySchedule;
  readonly hostedGameForDay: DaySchedule;
}

function byEngine(modules: readonly GameModule<unknown>[]): ReadonlyMap<string, GameModule<unknown>> {
  const kept = new Map<string, GameModule<unknown>>();
  for (const module of modules) {
    const id = engineId(module.definition);
    if (kept.has(id)) throw new Error(`scheduleOf: engine ${id} is listed twice`);
    kept.set(id, module);
  }
  return kept;
}

// Each cycle starts after the table and after the cycle before it, so a new cycle only ever takes
// over days from its own start on.
function checkCycles(table: readonly CalendarEntry[], cycles: readonly CalendarCycle[]): void {
  let floor = table.at(-1)?.day ?? -1;
  for (const cycle of cycles) {
    if (!Number.isSafeInteger(cycle.from) || cycle.from <= floor) throw new Error(`scheduleOf: a cycle starts on day ${cycle.from}, not after day ${floor}`);
    if (cycle.slots.length === 0) throw new Error(`scheduleOf: the cycle from day ${cycle.from} has no slot`);
    floor = cycle.from;
  }
}

function cycleSlot(cycles: readonly CalendarCycle[], day: number): CalendarSlot | undefined {
  for (let index = cycles.length - 1; index >= 0; index--) {
    const cycle = cycles[index]!;
    if (cycle.from <= day) return cycle.slots[(day - cycle.from) % cycle.slots.length];
  }
  return undefined;
}

function spanOf(table: readonly CalendarEntry[], cycles: readonly CalendarCycle[]): string {
  const first = table[0]?.day ?? cycles[0]?.from ?? "none";
  return cycles.length > 0 ? `from day ${first} on` : `from day ${first} to day ${table.at(-1)?.day ?? "none"}`;
}

// Each day plays the engine its entry, or else its cycle, pins. A day off the calendar, or whose
// engine is no longer kept, is refused: it never falls back on another game or version of the rules.
export function scheduleOf(table: readonly CalendarEntry[], modules: readonly GameModule<unknown>[], cycles: readonly CalendarCycle[] = []): DaySchedule {
  checkCycles(table, cycles);
  const kept = byEngine(modules);
  const days: ReadonlyMap<number, CalendarSlot> = new Map(table.map((entry) => [entry.day, entry]));
  const span = spanOf(table, cycles);
  return (day) => {
    if (!Number.isSafeInteger(day) || day < 0) throw new RangeError(`gameForDay: day ${day} is not a non-negative integer`);
    const slot = days.get(day) ?? cycleSlot(cycles, day);
    if (slot === undefined) throw new RangeError(`gameForDay: day ${day} is not on the calendar, which runs ${span}`);
    const module = kept.get(slot.engine);
    if (module === undefined || module.definition.id !== slot.game) {
      throw new Error(`gameForDay: day ${day} pins ${slot.engine}, which no kept engine provides`);
    }
    return module;
  };
}

// The site plays a day on the hosted twin of the very engine the verifier ranks it with, never on
// whatever version of the game is current.
export function daysOf(table: readonly CalendarEntry[], cycles: readonly CalendarCycle[], engines: readonly KeptEngine[]): Days {
  for (const { module, hosted } of engines) {
    if (hosted.definition !== module.definition) throw new Error(`daysOf: the hosted ${engineId(module.definition)} does not play the same rules`);
  }
  return {
    gameForDay: scheduleOf(table, engines.map((engine) => engine.module), cycles),
    hostedGameForDay: scheduleOf(table, engines.map((engine) => engine.hosted), cycles),
  };
}
