/** Pure daylight curves and clock text. The world clock itself lives in the engine. */
import type { DayPhase, WorldTime } from "../../engine/core/world-clock";

type Rgb = readonly [number, number, number];

const NIGHT: Rgb = [0.44, 0.44, 0.84];

/**
 * Ambient light by hour. Night is moonlit indigo rather than black, so terrain
 * and actors stay readable away from lamps.
 */
const AMBIENT_KEYS: ReadonlyArray<readonly [hour: number, color: Rgb]> = [
  [0, NIGHT],
  [4.5, NIGHT],
  [5.5, [0.7, 0.62, 0.84]],
  [6.5, [1, 0.84, 0.78]],
  [7.5, [1, 1, 1]],
  [17, [1, 1, 1]],
  [18.5, [1, 0.82, 0.64]],
  [19.75, [0.78, 0.58, 0.74]],
  [21, NIGHT],
  [24, NIGHT],
];

const PHASE_LABELS: Readonly<Record<DayPhase, string>> = {
  dawn: "Dawn",
  day: "Day",
  dusk: "Dusk",
  night: "Night",
};

/** Multiplier for each color channel of an outdoor scene. */
export function ambientLight(hour: number): Rgb {
  const next = AMBIENT_KEYS.findIndex(([keyHour]) => keyHour > hour);
  if (next <= 0) return NIGHT;
  const [startHour, start] = AMBIENT_KEYS[next - 1];
  const [endHour, end] = AMBIENT_KEYS[next];
  const amount = (hour - startHour) / (endHour - startHour);
  return [
    start[0] + (end[0] - start[0]) * amount,
    start[1] + (end[1] - start[1]) * amount,
    start[2] + (end[2] - start[2]) * amount,
  ];
}

/** Outdoor lamp brightness, from 0 in daylight to 1 at night. */
export function lampStrength(hour: number): number {
  const ramp = (from: number, to: number): number =>
    Math.max(0, Math.min(1, (hour - from) / (to - from)));
  return hour < 12 ? 1 - ramp(5.5, 7) : ramp(17.75, 19.25);
}

/** Clock text in ten-minute steps, such as "6:30 PM". */
export function clockLabel(hour: number): string {
  // The epsilon keeps an exact ten-minute hour from flooring to the step below.
  const steps = Math.floor(hour * 6 + 1e-6);
  const wholeHour = Math.floor(steps / 6);
  const minutes = String((steps % 6) * 10).padStart(2, "0");
  return `${wholeHour % 12 || 12}:${minutes} ${wholeHour < 12 ? "AM" : "PM"}`;
}

export function phaseLabel(phase: DayPhase): string {
  return PHASE_LABELS[phase];
}

export function dateLabel(time: WorldTime): string {
  const season = time.season[0].toUpperCase() + time.season.slice(1);
  return `${season} ${time.dayOfSeason}, Year ${time.year}`;
}
