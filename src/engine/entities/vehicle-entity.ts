/** One shared Taurus per Baddlar surface. Seat order determines control. */
import { GameEntity } from "./game-entity";
import { EntityKind, GameState } from "../types";
import { DriveControls, PARK } from "../systems/vehicle-motion";

export const TAURUS_ID = "outside/surface:salvage-yard:taurus";
export const YARD = { x: 41, y: 63 };

export class VehicleEntity extends GameEntity {
  readonly kind = EntityKind.VEHICLE;
  condition = 0;
  seats: string[] = [];
  generation = 0;
  parkedSince = 0;
  handingOver = false;
  braking = true;
  #hostTick = 0;
  /** Unscaled server ticks. Resting and time dilation must never accelerate exit timers. */
  get hostTick(): number {
    return this.#hostTick;
  }
  #inputAge = 0;
  /** Expire continuous LAN input even when the simulation clock slows. */
  advanceInput(seconds: number): void {
    this.#hostTick++;
    this.#inputAge += seconds;
    if (this.#inputAge >= 0.25) this.controls = PARK;
  }
  #contacts = new Set<string>();
  #requests = new Map<string, number>();
  get contacts(): Set<string> {
    return this.#contacts;
  }
  get requests(): Map<string, number> {
    return this.#requests;
  }
  #controls: DriveControls = PARK;
  constructor() {
    super(YARD.x, YARD.y);
    this.id = TAURUS_ID;
    this.facingAngle = -Math.PI / 2;
  }
  /** Transient driver controls never enter a save or network frame. */
  get controls(): DriveControls {
    return this.#controls;
  }
  set controls(value: DriveControls) {
    this.#controls = value;
    this.#inputAge = 0;
    this.braking = value.brake;
  }
}

/** Look up the surface's single vehicle, including on hydrated worlds. */
export function taurus(state: GameState): VehicleEntity | undefined {
  const car = state.entityManager?.getById?.(TAURUS_ID);
  return car?.kind === EntityKind.VEHICLE ? car : undefined;
}
export function seated(state: GameState, id: string): boolean {
  return taurus(state)?.seats.includes(id) ?? false;
}
