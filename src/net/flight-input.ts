/** Flight input, keyframe metadata, and network cadence. */
import type { FlightProjectile } from "../engine/flight/flight-combat";
import { FlightControls } from "../engine/flight/flight-controls";
import { FlightRock, FlightSalvage } from "../engine/flight/flight-world";

export interface FlightInputSample extends FlightControls {
  seq: number;
  tick: number;
}

export interface FlightMode {
  type: "flight_mode";
  epoch: number;
  actorId: string;
  tick: number;
  width: number;
  height: number;
  rocks: FlightRock[];
}

export interface FlightObjects {
  type: "flight_objects";
  epoch: number;
  tick: number;
  /** Shared world time. Pilots receive no ground state while flying. */
  clockTicks?: number;
  reset?: boolean;
  upserts: FlightProjectile[];
  removed: number[];
  rocks?: FlightRock[];
  rockRemovals?: number[];
  salvage?: Pick<FlightSalvage, "id" | "x" | "y" | "expires">[];
  status?: {
    cargo: number;
    scanning: boolean;
    towing: boolean;
    contract?: string;
    progress?: number;
  };
}

export const FLIGHT_SUBSTEPS = 3;
export const FLIGHT_INPUT_LEAD = 8;
export const FLIGHT_INPUT_WINDOW = 16;
export const FLIGHT_INPUT_HOLD = 9;
/** World ticks between clock updates to a pilot, about a second apart. */
export const FLIGHT_CLOCK_INTERVAL = 20;

export function isFlightInput(sample: unknown): sample is FlightInputSample {
  if (!sample || typeof sample !== "object") return false;
  const value = sample as Partial<FlightInputSample>;
  return (
    Number.isSafeInteger(value.seq) &&
    value.seq! > 0 &&
    value.seq! <= 0xffffffff &&
    Number.isSafeInteger(value.tick) &&
    value.tick! >= 0 &&
    [-1, 0, 1].includes(value.turn!) &&
    [-1, 0, 1].includes(value.thrust!) &&
    typeof value.brake === "boolean" &&
    (value.primary === undefined || typeof value.primary === "boolean") &&
    (value.secondary === undefined || typeof value.secondary === "boolean") &&
    (value.utility === undefined || typeof value.utility === "boolean") &&
    (value.scan === undefined || typeof value.scan === "boolean") &&
    (value.scoop === undefined || typeof value.scoop === "boolean") &&
    (value.tow === undefined || typeof value.tow === "boolean") &&
    (value.practice === undefined || typeof value.practice === "boolean")
  );
}
