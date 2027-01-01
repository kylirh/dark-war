/** Pure math behind the touch controls. */
import type { DriveControls } from "../../engine/systems/vehicle-motion";

/** Inside this distance (world px) the player has arrived under the finger. */
export const ARRIVE_PX = 10;
/** Directions are rounded to this many steps, so a resting finger is steady. */
const HEADINGS = 64;

/** Velocity toward an offset from the player, or a stop once there. */
export function steerToward(
  dx: number,
  dy: number,
  speed: number,
): { vx: number; vy: number } {
  if (Math.hypot(dx, dy) < ARRIVE_PX) return { vx: 0, vy: 0 };
  const step = (Math.PI * 2) / HEADINGS;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

/** Turn the car toward the finger while moving. Close to the car, brake. */
export function driveToward(
  dx: number,
  dy: number,
  facing: number,
): DriveControls {
  if (Math.hypot(dx, dy) < 32) return { throttle: 0, steer: 0, brake: true };
  const wanted = Math.atan2(dy, dx) - facing;
  const angle = Math.atan2(Math.sin(wanted), Math.cos(wanted));
  return {
    throttle: 1,
    steer: Math.abs(angle) < 0.09 ? 0 : angle > 0 ? 1 : -1,
    brake: false,
  };
}

/** Zoom levels to move for a pinch whose fingers went from `from` to `to`. */
export function pinchStep(from: number, to: number): -1 | 0 | 1 {
  if (from <= 0) return 0;
  const ratio = to / from;
  if (ratio > 1.35) return 1;
  if (ratio < 0.74) return -1;
  return 0;
}
