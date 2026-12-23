/**
 * Tiredness, hunger and loneliness.
 *
 * Needs follow the shared world clock rather than the plane's own tick count,
 * so they stay in step with bedtime even while a plane sleeps or rests.
 */

import { NeedsComponent } from "../../types";
import { WORLD_START_HOUR, WorldTime } from "../../core/world-clock";

/** What an actor is doing, as far as its needs are concerned. */
export interface NeedsContext {
  sleeping: boolean;
  eating: boolean;
  inCompany: boolean;
}

/** Points gained (or lost) per world-clock hour. */
const ENERGY_AWAKE = -5.5;
const ENERGY_ASLEEP = 13;
const FOOD_AWAKE = -10;
const FOOD_ASLEEP = -5;
const FOOD_EATING = 60;
const COMPANY_ALONE = -4;
const COMPANY_TOGETHER = 40;

/** A gap longer than this means the plane was asleep, not merely slow. */
const MAX_LIVED_GAP_HOURS = 1;
/** After a long gap the actor is assumed to have looked after itself. */
const UNSEEN_MINIMUM = 60;

/** Needs of an actor who is up, fed and ready for a new world's first morning. */
export function createNeeds(): NeedsComponent {
  return { energy: 89, food: 90, company: 55, asOfHour: WORLD_START_HOUR };
}

/** Hours since midnight on day 0. */
export function absoluteHour(time: Pick<WorldTime, "day" | "hour">): number {
  return time.day * 24 + time.hour;
}

const clampNeed = (value: number): number =>
  Math.max(0, Math.min(100, Math.round(value * 1000) / 1000));

/** Bring needs up to `hour`, given what the actor has been doing since. */
export function advanceNeeds(
  needs: NeedsComponent,
  hour: number,
  context: NeedsContext,
): void {
  const elapsed = hour - needs.asOfHour;
  needs.asOfHour = hour;
  if (elapsed <= 0) return;
  if (elapsed > MAX_LIVED_GAP_HOURS) {
    needs.energy = Math.max(needs.energy, UNSEEN_MINIMUM);
    needs.food = Math.max(needs.food, UNSEEN_MINIMUM);
    needs.company = Math.max(needs.company, UNSEEN_MINIMUM);
    return;
  }
  const { sleeping, eating, inCompany } = context;
  needs.energy = clampNeed(
    needs.energy + elapsed * (sleeping ? ENERGY_ASLEEP : ENERGY_AWAKE),
  );
  needs.food = clampNeed(
    needs.food +
      elapsed * (eating ? FOOD_EATING : sleeping ? FOOD_ASLEEP : FOOD_AWAKE),
  );
  needs.company = clampNeed(
    needs.company + elapsed * (inCompany ? COMPANY_TOGETHER : COMPANY_ALONE),
  );
}
