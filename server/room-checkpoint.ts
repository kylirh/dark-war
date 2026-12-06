/** Versioned, atomic checkpoints for named multiplayer room worlds. */
import {
  validFlightSave,
  validSavedShip,
} from "../src/engine/flight/flight-save";
import type {
  FlightShip,
  FlightState,
} from "../src/engine/flight/flight-world";
import type { WorldAddress } from "../src/engine/core/world-space";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Player, SerializedState } from "../src/engine/types";
import { PROTOCOL_VERSION } from "../src/net/protocol";

export interface SavedRoomPilot {
  verifier: string;
  player: Player;
  address: WorldAddress;
  ship?: FlightShip;
}

export interface RoomCheckpoint {
  seed: number;
  worlds: SerializedState[];
  pilots?: SavedRoomPilot[];
  flight?: FlightState;
}

export function loadRoomCheckpoint(
  directory: string,
  roomId: string,
): RoomCheckpoint | undefined {
  let json: string;
  try {
    json = readFileSync(join(directory, `${roomId}.json`), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const checkpoint = JSON.parse(json) as RoomCheckpoint & { version: number };
  if (
    checkpoint.version !== PROTOCOL_VERSION ||
    !Number.isSafeInteger(checkpoint.seed) ||
    !Array.isArray(checkpoint.worlds) ||
    (checkpoint.flight !== undefined && !validFlightSave(checkpoint.flight)) ||
    (checkpoint.pilots !== undefined &&
      (!Array.isArray(checkpoint.pilots) ||
        checkpoint.pilots.some(
          (pilot) =>
            !pilot?.player ||
            !pilot.address ||
            (pilot.ship !== undefined &&
              (!validSavedShip(pilot.ship) ||
                pilot.ship.id !== pilot.player.id)),
        )))
  ) {
    throw new Error(`Unsupported Dark War room checkpoint for ${roomId}`);
  }
  return checkpoint;
}

export function saveRoomCheckpoint(
  directory: string,
  roomId: string,
  checkpoint: RoomCheckpoint,
): void {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, `${roomId}.json`);
  const temporaryPath = `${path}.${process.pid}.tmp`;
  writeFileSync(
    temporaryPath,
    JSON.stringify({ version: PROTOCOL_VERSION, ...checkpoint }),
  );
  renameSync(temporaryPath, path);
}
