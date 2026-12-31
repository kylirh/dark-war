/** Pure rule for when the player's health counts as critical. */

/** Health at or below this share of the maximum is critical. */
export const CRITICAL_HEALTH_FRACTION = 0.25;

/** True only for finite positive values with HP at or below a quarter of max. */
export function isCriticalHealth(hp: number, hpMax: number): boolean {
  if (!Number.isFinite(hp) || !Number.isFinite(hpMax)) return false;
  if (hp <= 0 || hpMax <= 0) return false;
  return hp <= hpMax * CRITICAL_HEALTH_FRACTION;
}
