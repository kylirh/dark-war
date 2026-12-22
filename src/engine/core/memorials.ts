/** Validation and copying for the lasting gravestones held by a world plane. */

import { Memorial } from "../types";

/** Reject malformed memorials before a save or snapshot enters live state. */
export function validateMemorials(
  memorials: readonly Memorial[],
  width: number,
  height: number,
): void {
  const ids = new Set<string>();
  for (const memorial of memorials) {
    if (!memorial.id || ids.has(memorial.id)) {
      throw new Error(`Invalid memorial id: ${memorial.id}`);
    }
    ids.add(memorial.id);
    if (
      typeof memorial.playerId !== "string" ||
      typeof memorial.name !== "string" ||
      typeof memorial.cause !== "string" ||
      ![
        memorial.tick,
        memorial.clockTicks,
        memorial.depth,
        memorial.score,
      ].every(Number.isFinite)
    ) {
      throw new Error(`Memorial ${memorial.id} is incomplete`);
    }
    if (
      !Number.isInteger(memorial.x) ||
      !Number.isInteger(memorial.y) ||
      memorial.x < 0 ||
      memorial.y < 0 ||
      memorial.x >= width ||
      memorial.y >= height
    ) {
      throw new Error(`Memorial ${memorial.id} is outside the world plane`);
    }
  }
}

/** Copy records so snapshots never share mutable references with live state. */
export function cloneMemorials(memorials: readonly Memorial[]): Memorial[] {
  return memorials.map((memorial) => ({ ...memorial }));
}
