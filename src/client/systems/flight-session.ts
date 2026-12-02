import { FLIGHT_SUBSTEPS, FlightInputSample } from "../../net/flight-input";
/** Client flight input, display and return-to-ground lifecycle. */
import { HULLS } from "../../engine/flight/flight-content";
import { FlightControls } from "../../engine/flight/flight-controls";
import {
  canDock,
  FlightRock,
  FlightShip,
  FlightState,
  stepFlight,
  stepFlightShip,
} from "../../engine/flight/flight-world";
import { FlightView } from "./flight-view";

const FLIGHT_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ShiftLeft",
  "ShiftRight",
]);

function axis(negative: boolean, positive: boolean): -1 | 0 | 1 {
  if (negative === positive) return 0;
  return positive ? 1 : -1;
}

/** Owns input while the flight view is active and releases it on return. */
export class FlightSession {
  readonly view: FlightView;
  private readonly abort = new AbortController();
  private readonly held = new Set<string>();
  private readonly inputs = new Map<string, FlightControls>();
  private readonly hud = document.createElement("section");
  private readonly readout = document.createElement("div");
  private readonly controlHint = document.createElement("div");
  private readonly landButton = document.createElement("button");
  private readonly ship: FlightShip;
  private serverTick = 0;
  private nextInputTick = 0;
  private inputSeq = 0;
  private pending = new Map<number, FlightInputSample>();
  private batch: FlightInputSample[] = [];

  constructor(
    readonly state: FlightState,
    actorId: string,
    private readonly dock: FlightRock,
    private readonly onReturn: () => void,
    public readonly practice = false,
    private readonly openMenu?: () => void,
    private readonly sendInputs?: (
      samples: readonly FlightInputSample[],
    ) => void,
    public readonly epoch = 0,
  ) {
    const ship = state.ships.find((candidate) => candidate.id === actorId);
    if (!ship) throw new Error("Flight session needs a controlled ship");
    this.ship = ship;
    this.view = new FlightView(dock);
    this.view.setRocks(state.rocks);
    this.hud.className = "flight-hud";
    this.hud.setAttribute("aria-label", "Flight controls");
    this.controlHint.textContent =
      "Arrows / WASD to fly · Shift to brake · O to dock · Esc for " +
      (practice ? "ground" : "menu");
    this.landButton.type = "button";
    this.landButton.textContent = "Land";
    this.landButton.addEventListener("click", this.land);
    this.hud.append(this.readout, this.controlHint, this.landButton);
    document.querySelector(".game-area")?.append(this.hud);
    const options = { capture: true, signal: this.abort.signal };
    window.addEventListener("keydown", this.onKeyDown, options);
    window.addEventListener("keyup", this.onKeyUp, options);
    window.addEventListener("blur", this.clearControls, {
      signal: options.signal,
    });
  }

  private pressed(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }

  private readonly clearControls = (): void => this.held.clear();

  private readonly land = (): void => {
    if (canDock(this.ship, this.dock)) this.onReturn();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (document.body.classList.contains("imb-modal-open")) {
      this.clearControls();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing)
      return;
    if (FLIGHT_KEYS.has(event.code)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.held.add(event.code);
      return;
    }
    if (event.code === "Escape" || event.code === "KeyO") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.code === "Escape" && this.practice) this.onReturn();
      else if (event.code === "Escape") {
        this.clearControls();
        this.openMenu?.();
      } else if (event.code === "KeyO") this.land();
      return;
    }
    if (event.code !== "Tab" && event.code !== "Enter")
      event.stopImmediatePropagation();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
    if (FLIGHT_KEYS.has(event.code)) event.stopImmediatePropagation();
  };

  /** Stable ID of the actor controlled by this view. */
  get actorId(): string {
    return this.ship.id;
  }

  /** Advance exactly one flight step. */
  public step(): void {
    const controls: FlightControls = {
      turn: axis(
        this.pressed("ArrowLeft", "KeyA"),
        this.pressed("ArrowRight", "KeyD"),
      ),
      thrust: axis(
        this.pressed("ArrowDown", "KeyS"),
        this.pressed("ArrowUp", "KeyW"),
      ),
      brake: this.pressed("ShiftLeft", "ShiftRight"),
    };
    if (!this.sendInputs) {
      this.inputs.set(this.ship.id, controls);
      stepFlight(this.state, this.inputs);
      return;
    }
    const tick = Math.max(
      this.nextInputTick,
      this.serverTick + FLIGHT_SUBSTEPS,
    );
    if (tick > this.serverTick + 12) return;
    this.nextInputTick = tick + 1;
    const sample: FlightInputSample = {
      ...controls,
      seq: ++this.inputSeq,
      tick,
    };
    this.pending.set(tick, sample);
    this.batch.push(sample);
    stepFlightShip(this.state, this.ship, sample);
    if (this.batch.length === FLIGHT_SUBSTEPS) {
      this.sendInputs(this.batch);
      this.batch = [];
    }
  }

  /** Reset motion to the server pose and replay only future local samples. */
  public reconcile(
    tick: number,
    ack: number,
    visible: readonly FlightShip[],
  ): void {
    this.serverTick = tick;
    this.state.tick = tick;
    const local = visible.find((actor) => actor.id === this.ship.id);
    if (!local) return;
    const prior = new Map(this.state.ships.map((ship) => [ship.id, ship]));
    Object.assign(this.ship, local);
    this.state.ships = visible.map((actor) => {
      if (actor.id === local.id) return this.ship;
      const previous = prior.get(actor.id);
      return {
        ...actor,
        previousX: previous?.x ?? actor.x,
        previousY: previous?.y ?? actor.y,
        previousHeading: previous?.heading ?? actor.heading,
      };
    });
    for (const [step, input] of this.pending) {
      if (step < tick || input.seq <= ack) this.pending.delete(step);
      else stepFlightShip(this.state, this.ship, input);
    }
  }

  /** Build the Pixi scene for the requested viewport. */
  public render(width: number, height: number, alpha: number): void {
    this.view.update(this.state, this.ship, width, height, alpha);
    const distance = Math.round(
      Math.hypot(this.ship.x - this.dock.x, this.ship.y - this.dock.y),
    );
    const speed = Math.round(Math.hypot(this.ship.vx, this.ship.vy));
    const clear = canDock(this.ship, this.dock);
    this.landButton.disabled = !clear;
    const bearing = Math.atan2(
      this.dock.y - this.ship.y,
      this.dock.x - this.ship.x,
    );
    const sectors = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
    const direction = sectors[(Math.round(bearing / (Math.PI / 4)) + 8) % 8];
    const message = `${HULLS[this.ship.hull].name} · Speed ${speed} · ${clear ? "Cleared to dock" : `Beacon ${direction} ${distance}`}`;
    if (this.readout.textContent !== message)
      this.readout.textContent = message;
  }

  /** Release flight input and restore the ground presentation owner. */
  public dispose(): void {
    this.abort.abort();
    this.hud.remove();
    this.view.destroy();
  }
}
