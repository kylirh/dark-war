/**
 * The shared world clock: one date and time for every plane in a world session.
 *
 * Only a host advances it (the offline client loop or the multiplayer room), by
 * elapsed simulated time. Everything else reads it through `getWorldTime`.
 * A tick here is `SIM_DT_MS` of simulated time, the same unit as `sim.nowTick`,
 * but the two counters differ: `nowTick` is per plane and stops while a plane is
 * empty, while the clock is common to all planes.
 */
import { SIM_DT_MS } from "../systems/simulation/constants";

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export type DayPhase = "dawn" | "day" | "dusk" | "night";

export interface WorldCalendar {
  /** Simulation ticks in one day. 24,000 is 20 minutes at full speed. */
  ticksPerDay: number;
  daysPerSeason: number;
}

export const WORLD_CALENDAR: Readonly<WorldCalendar> = {
  ticksPerDay: 24_000,
  daysPerSeason: 28,
};

/** Hour at which each phase begins. Night runs across midnight until dawn. */
export const PHASE_START_HOURS: Readonly<Record<DayPhase, number>> = {
  dawn: 5,
  day: 7,
  dusk: 18,
  night: 20.5,
};

/** New worlds begin on the first morning of spring. */
export const WORLD_START_HOUR = 8;
export const WORLD_START_TICKS =
  (WORLD_START_HOUR / 24) * WORLD_CALENDAR.ticksPerDay;

export interface WorldClock {
  /** Whole ticks since midnight on day 0. */
  ticks: number;
  /** Simulated time not yet counted as a tick. Never saved or sent. */
  remainderMs: number;
}

export interface WorldTime {
  /** Absolute day index from 0. It only goes up. */
  day: number;
  /** Fractional hour in the range [0, 24). */
  hour: number;
  phase: DayPhase;
  season: Season;
  /** Day within the season, from 1. */
  dayOfSeason: number;
  /** Year from 1. */
  year: number;
}

export function createWorldClock(
  ticks: number = WORLD_START_TICKS,
): WorldClock {
  return { ticks, remainderMs: 0 };
}

/** Advance by simulated milliseconds, after any rest or CTDM time scaling. */
export function advanceWorldClock(
  clock: WorldClock,
  simulatedMs: number,
): void {
  const elapsed = clock.remainderMs + simulatedMs;
  const ticks = Math.floor(elapsed / SIM_DT_MS);
  clock.ticks += ticks;
  clock.remainderMs = elapsed - ticks * SIM_DT_MS;
}

/** Move the clock to an exact day and hour. For new worlds, tools and tests. */
export function setWorldTime(
  clock: WorldClock,
  day: number,
  hour: number,
  calendar: WorldCalendar = WORLD_CALENDAR,
): void {
  clock.ticks = Math.round((day + hour / 24) * calendar.ticksPerDay);
  clock.remainderMs = 0;
}

/** Read the current date and time from game state. */
export function getWorldTime(
  { clock }: { clock: Pick<WorldClock, "ticks"> },
  calendar: WorldCalendar = WORLD_CALENDAR,
): WorldTime {
  const day = Math.floor(clock.ticks / calendar.ticksPerDay);
  const hour =
    ((clock.ticks - day * calendar.ticksPerDay) * 24) / calendar.ticksPerDay;
  const season = Math.floor(day / calendar.daysPerSeason);
  return {
    day,
    hour,
    phase: phaseAt(hour),
    season: SEASONS[season % SEASONS.length],
    dayOfSeason: (day % calendar.daysPerSeason) + 1,
    year: Math.floor(season / SEASONS.length) + 1,
  };
}

export function phaseAt(hour: number): DayPhase {
  if (hour < PHASE_START_HOURS.dawn) return "night";
  if (hour < PHASE_START_HOURS.day) return "dawn";
  if (hour < PHASE_START_HOURS.dusk) return "day";
  if (hour < PHASE_START_HOURS.night) return "dusk";
  return "night";
}

/** Whether an hour is in [start, end). The window may cross midnight. */
export function isHourWithin(
  hour: number,
  start: number,
  end: number,
): boolean {
  return start <= end
    ? hour >= start && hour < end
    : hour >= start || hour < end;
}
