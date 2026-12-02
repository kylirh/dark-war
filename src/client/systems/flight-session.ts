import type { FlightProjectile } from "../../engine/flight/flight-combat";
import {
  FLIGHT_INPUT_HOLD,
  FLIGHT_INPUT_LEAD,
  FLIGHT_INPUT_WINDOW,
  FLIGHT_SUBSTEPS,
  FlightInputSample,
} from "../../net/flight-input";
/** Client flight input, display and return-to-ground lifecycle. */
import {
  FLIGHT_DOCKS,
  FlightDockId,
  HULLS,
  OPEN_DOCKS,
} from "../../engine/flight/flight-content";
import {
  FLIGHT_IDLE,
  FLIGHT_STEP_SECONDS,
  FlightControls,
} from "../../engine/flight/flight-controls";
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
  "Space",
  "KeyF",
  "KeyQ",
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
  private readonly chart = document.createElement("select");
  private currentDock: FlightRock;
  private selectedDock: FlightDockId | undefined;
  private readonly ship: FlightShip;
  private serverTick = 0;
  private nextInputTick = 0;
  private inputSeq = 0;
  private pending = new Map<number, FlightInputSample>();
  private batch: FlightInputSample[] = [];
  private appliedInput?: FlightInputSample;
  private presentationTick = 0;

  constructor(
    readonly state: FlightState,
    actorId: string,
    dock: FlightRock,
    private readonly onReturn: (dock?: FlightDockId) => void,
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
    this.currentDock = dock;
    this.view = new FlightView(dock, !practice);
    if (!practice) {
      this.chart.setAttribute("aria-label", "Flight destination");
      for (const id of OPEN_DOCKS) {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = FLIGHT_DOCKS[id].name;
        this.chart.append(option);
      }
      this.selectedDock = OPEN_DOCKS.reduce((closest, id) =>
        Math.hypot(ship.x - FLIGHT_DOCKS[id].x, ship.y - FLIGHT_DOCKS[id].y) <
        Math.hypot(
          ship.x - FLIGHT_DOCKS[closest].x,
          ship.y - FLIGHT_DOCKS[closest].y,
        )
          ? id
          : closest,
      );
      this.chart.value = this.selectedDock;
      this.chart.addEventListener("change", () =>
        this.selectDock(this.chart.value as FlightDockId),
      );
      this.hud.append(this.chart);
      this.selectDock(this.selectedDock);
    }
    this.view.setRocks(state.rocks);
    this.hud.className = "flight-hud";
    this.hud.setAttribute("aria-label", "Flight controls");
    this.controlHint.textContent =
      "Arrows / WASD to fly · Shift to brake · Space guns · F missile · Q utility · N to cycle beacons · O to dock · Esc for " +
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
    const nearby = OPEN_DOCKS.find((id) =>
      canDock(this.ship, FLIGHT_DOCKS[id]),
    );
    if (this.practice && canDock(this.ship, this.currentDock)) this.onReturn();
    else if (!this.practice && nearby) this.onReturn(nearby);
  };

  private selectDock(id: FlightDockId): void {
    this.selectedDock = id;
    this.chart.value = id;
    this.currentDock = FLIGHT_DOCKS[id];
    this.view.selectBeacon(this.currentDock);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (document.body.classList.contains("imb-modal-open")) {
      this.clearControls();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing)
      return;
    if (event.code === "KeyN" && this.selectedDock) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat)
        this.selectDock(
          OPEN_DOCKS[
            (OPEN_DOCKS.indexOf(this.selectedDock) + 1) % OPEN_DOCKS.length
          ],
        );
      return;
    }
    if (
      event.target === this.chart &&
      (event.code.startsWith("Arrow") || event.code === "Space")
    )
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

  /** Hull loss is handled by the active host. */
  get destroyed(): boolean {
    return this.ship.vitals.armor <= 0;
  }

  /** Keyframe births and removals maintain the client's cosmetic shot set. */
  public updateProjectiles(
    tick: number,
    upserts: FlightProjectile[],
    removed: number[],
    reset = false,
  ): void {
    const active = new Map(
      (reset ? [] : (this.state.projectiles ?? [])).map((shot) => [
        shot.id,
        shot,
      ]),
    );
    for (const id of removed) active.delete(id);
    for (const shot of upserts) active.set(shot.id, { ...shot });
    this.presentationTick = Math.max(this.presentationTick, tick);
    this.state.projectiles = [...active.values()].filter(
      (shot) => shot.expires > tick,
    );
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
      primary: this.pressed("Space"),
      secondary: this.pressed("KeyF"),
      utility: this.pressed("KeyQ"),
    };
    if (!this.sendInputs) {
      this.inputs.set(this.ship.id, controls);
      stepFlight(this.state, this.inputs);
      return;
    }
    this.presentationTick++;
    this.state.projectiles = this.state.projectiles?.filter((shot) => {
      shot.x += shot.vx * FLIGHT_STEP_SECONDS;
      shot.y += shot.vy * FLIGHT_STEP_SECONDS;
      return shot.expires > this.presentationTick;
    });
    const tick = Math.max(
      this.nextInputTick,
      this.serverTick + FLIGHT_INPUT_LEAD,
    );
    if (tick > this.serverTick + FLIGHT_INPUT_WINDOW) return;
    if (this.batch.some((sample) => sample.tick < this.serverTick))
      this.batch = [];
    this.nextInputTick = tick + 1;
    const sample: FlightInputSample = {
      ...controls,
      seq: ++this.inputSeq,
      tick,
    };
    this.pending.set(tick, sample);
    this.batch.push(sample);
    stepFlightShip(this.state, this.ship, sample);
    if (
      this.batch.length === FLIGHT_SUBSTEPS ||
      tick === this.serverTick + FLIGHT_INPUT_WINDOW
    ) {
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
      if (input.seq === ack) this.appliedInput = input;
      if (step < tick || input.seq <= ack) this.pending.delete(step);
    }
    let held = this.appliedInput;
    for (
      let step = tick;
      step < this.nextInputTick && this.pending.size;
      step++
    ) {
      held = this.pending.get(step) ?? held;
      this.state.tick = step;
      stepFlightShip(
        this.state,
        this.ship,
        held && step - held.tick <= FLIGHT_INPUT_HOLD ? held : FLIGHT_IDLE,
      );
    }
    this.state.tick = tick;
  }

  /** Build the Pixi scene for the requested viewport. */
  public render(width: number, height: number, alpha: number): void {
    this.view.update(this.state, this.ship, width, height, alpha);
    const distance = Math.round(
      Math.hypot(
        this.ship.x - this.currentDock.x,
        this.ship.y - this.currentDock.y,
      ),
    );
    const speed = Math.round(Math.hypot(this.ship.vx, this.ship.vy));
    const clear = this.practice
      ? canDock(this.ship, this.currentDock)
      : OPEN_DOCKS.some((id) => canDock(this.ship, FLIGHT_DOCKS[id]));
    this.landButton.disabled = !clear;
    const bearing = Math.atan2(
      this.currentDock.y - this.ship.y,
      this.currentDock.x - this.ship.x,
    );
    const sectors = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
    const direction = sectors[(Math.round(bearing / (Math.PI / 4)) + 8) % 8];
    const vitals = this.ship.vitals;
    const threat =
      vitals.warningUntil > this.state.tick
        ? " · HOSTILE CONTACT"
        : vitals.lockId
          ? " · Missile lock"
          : "";
    const status = this.practice
      ? ""
      : ` · Hull ${Math.ceil(vitals.armor)} · Shield ${Math.ceil(vitals.shield)} · Missiles ${vitals.missiles} · Energy ${Math.round(vitals.energy)} · Heat ${Math.round(vitals.heat)}${threat}`;
    const message = `${HULLS[this.ship.hull].name} · Speed ${speed} · ${clear ? "Cleared to dock" : `Beacon ${direction} ${distance}`}${status}`;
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
