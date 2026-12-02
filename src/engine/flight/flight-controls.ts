/** Input accepted by the fixed-step flight simulation. */
export interface FlightControls {
  readonly turn: -1 | 0 | 1;
  readonly thrust: -1 | 0 | 1;
  readonly brake: boolean;
  readonly primary?: boolean;
  readonly secondary?: boolean;
  readonly utility?: boolean;
  readonly scan?: boolean;
  readonly scoop?: boolean;
  readonly tow?: boolean;
  readonly practice?: boolean;
}

export const FLIGHT_IDLE: FlightControls = { turn: 0, thrust: 0, brake: false };
export const FLIGHT_STEP_SECONDS = 1 / 60;
