/** Flight input, keyframe metadata, and network cadence. */
import { FlightControls } from "../engine/flight/flight-controls";
import { FlightRock } from "../engine/flight/flight-world";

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

export const FLIGHT_SUBSTEPS = 3;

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
    typeof value.brake === "boolean"
  );
}
