/** Client flight input, display and return-to-ground lifecycle. */
import type { FlightVitals } from "../../engine/flight/flight-combat";
import { Sound, SoundEffect } from "./sound";
import {
  flightTowReady,
  PRACTICE_ZONE,
} from "../../engine/flight/flight-ecology";
import { freightUnits, maxCargo } from "../../engine/flight/flight-equipment";
import {
  bindingFromEvent,
  keyCodeToLabel,
  KeyBindingAction,
  loadPreferences,
  UserPreferences,
} from "./preferences";
import {
  FLIGHT_INPUT_HOLD,
  FLIGHT_INPUT_LEAD,
  FLIGHT_INPUT_WINDOW,
  FLIGHT_SUBSTEPS,
  FlightInputSample,
  FlightObjects,
} from "../../net/flight-input";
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
import { FLIGHT_CAMERA_LEAD, FlightView } from "./flight-view";

/** Combat music lingers this many ticks after a hit. */
const UNDER_FIRE_TICKS = 160;
const HUNTER_RANGE = 1100;
const WEAPON_SOUNDS = [
  ["gunShots", SoundEffect.SHIP_GUN],
  ["missileShots", SoundEffect.SHIP_MISSILE],
  ["mineShots", SoundEffect.SHIP_MINE],
] as const;
const FLIGHT_ALIASES: Partial<Record<string, KeyBindingAction>> = {
  KeyW: "flightForward",
  KeyS: "flightReverse",
  KeyA: "flightLeft",
  KeyD: "flightRight",
  ShiftRight: "flightBrake",
};

const HELD_ACTIONS: readonly KeyBindingAction[] = [
  "flightForward",
  "flightReverse",
  "flightLeft",
  "flightRight",
  "flightBrake",
  "flightGuns",
  "flightMissile",
  "flightUtility",
  "flightScan",
  "flightScoop",
  "flightTow",
  "flightPractice",
];

function axis(negative: boolean, positive: boolean): -1 | 0 | 1 {
  if (negative === positive) return 0;
  return positive ? 1 : -1;
}

/** Owns input while the flight view is active and releases it on return. */
export class FlightSession {
  readonly view: FlightView;
  private readonly abort = new AbortController();
  private readonly held = new Map<string, KeyBindingAction>();
  private preferences = loadPreferences();
  private readonly map = document.createElement("canvas");
  private readonly detail = document.createElement("div");
  private sceneStatus?: FlightObjects["status"];
  private cruise = false;
  private touchHeading: number | undefined;
  private lastChartTick = -100;
  private warned = false;
  /** The vitals whose hits and shots have already been heard. */
  private heard: FlightVitals;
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
    this.ship = this.sendInputs
      ? { ...ship, vitals: { ...ship.vitals } }
      : ship;
    this.heard = { ...ship.vitals };
    if (this.sendInputs)
      this.state.ships = state.ships.map((actor) =>
        actor.id === actorId ? this.ship : actor,
      );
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
      this.chart.addEventListener("change", () => {
        this.selectDock(this.chart.value as FlightDockId);
        this.chart.blur();
      });
      this.hud.append(this.chart);
      this.selectDock(this.selectedDock);
    }
    this.view.setRocks(state.rocks);
    this.hud.className = "flight-hud";
    this.hud.setAttribute("aria-label", "Flight controls");
    this.controlHint.className = "flight-key-hint";
    this.updatePreferences(this.preferences);
    this.landButton.type = "button";
    this.landButton.textContent = "Land";
    this.landButton.addEventListener("click", this.land);
    this.map.hidden = true;
    this.map.width = 210;
    this.map.height = 155;
    this.map.setAttribute("aria-label", "Baddlar system chart");
    this.detail.className = "flight-detail";
    this.hud.append(
      this.readout,
      this.detail,
      this.controlHint,
      this.landButton,
      this.map,
    );
    document.querySelector(".game-area")?.append(this.hud);
    const options = { capture: true, signal: this.abort.signal };
    window.addEventListener("keydown", this.onKeyDown, options);
    window.addEventListener("keyup", this.onKeyUp, options);
    window.addEventListener("blur", this.clearControls, {
      signal: options.signal,
    });
  }

  /** Apply changed bindings on return from the game settings. */
  public updatePreferences(preferences: UserPreferences): void {
    this.preferences = preferences;
    this.clearControls();
    const bind = (action: KeyBindingAction): string =>
      keyCodeToLabel(this.preferences.keyBindings[action]);
    this.controlHint.textContent = `${bind("flightForward")} / ${bind("flightReverse")} thrust · ${bind("flightLeft")} / ${bind("flightRight")} turn · ${bind("flightBrake")} brake · ${bind("interact")} dock`;
    if (!this.practice)
      this.controlHint.textContent += ` · ${bind("flightChart")} chart`;
    this.controlHint.title = `${bind("flightGuns")} guns · ${bind("flightMissile")} missiles · ${bind("flightUtility")} ability · ${bind("flightBeacon")} beacons · ${bind("flightScan")} scan · ${bind("flightScoop")} scoop · ${bind("flightCruise")} cruise · ${bind("flightTow")} tow · ${bind("flightPractice")} practice zone`;
  }

  private pressed(action: KeyBindingAction): boolean {
    for (const held of this.held.values()) if (held === action) return true;
    return false;
  }

  private readonly clearControls = (): void => {
    this.held.clear();
    this.touchHeading = undefined;
    this.cruise = false;
  };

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
    if (event.isComposing) return;
    if (
      event.target === this.chart &&
      (event.code.startsWith("Arrow") || event.code === "Space")
    )
      return;
    const binding = bindingFromEvent(event) ?? event.code;
    const keys = this.preferences.keyBindings;
    const device =
      event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey
        ? event.code
        : binding;
    const actions = Object.keys(keys) as KeyBindingAction[];
    const action =
      actions.find(
        (id) =>
          (id.startsWith("flight") || id === "interact" || id === "gameMenu") &&
          keys[id] === binding,
      ) ??
      actions.find((id) => HELD_ACTIONS.includes(id) && keys[id] === device) ??
      FLIGHT_ALIASES[device];
    if (action && HELD_ACTIONS.includes(action)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.held.set(event.code, action);
      if (
        [
          "flightForward",
          "flightReverse",
          "flightLeft",
          "flightRight",
          "flightBrake",
        ].includes(action)
      )
        this.cruise = false;
      return;
    }
    if (action && !event.repeat) this.runOnce(action);
    else if (!action && (event.code === "Tab" || event.code === "Enter"))
      return;
    if (action) event.preventDefault();
    event.stopImmediatePropagation();
  };

  /** Actions that happen once per press rather than while held. */
  private runOnce(action: KeyBindingAction): void {
    if (action === "flightBeacon" && this.selectedDock)
      this.selectDock(
        OPEN_DOCKS[
          (OPEN_DOCKS.indexOf(this.selectedDock) + 1) % OPEN_DOCKS.length
        ],
      );
    else if (action === "flightChart") this.map.hidden = !this.map.hidden;
    else if (action === "flightCruise") this.cruise = !this.cruise;
    else if (action === "interact") this.land();
    else if (action === "gameMenu") {
      if (this.practice) this.onReturn();
      else {
        this.clearControls();
        this.openMenu?.();
      }
    }
  }

  /** An on-screen button, standing in for the key of the same action. */
  public touchButton(action: KeyBindingAction, down: boolean): void {
    const source = `touch:${action}`;
    if (!down) this.held.delete(source);
    else if (HELD_ACTIONS.includes(action)) this.held.set(source, action);
    else this.runOnce(action);
  }

  /**
   * Turn toward a finger and thrust, given its offset from the middle of the
   * view. Undefined lets go.
   */
  public touchSteer(offset: { x: number; y: number } | undefined): void {
    if (!offset) {
      this.touchHeading = undefined;
      return;
    }
    // The view looks ahead, so a fast ship sits behind the middle.
    this.touchHeading = Math.atan2(
      offset.y + this.ship.vy * FLIGHT_CAMERA_LEAD,
      offset.x + this.ship.vx * FLIGHT_CAMERA_LEAD,
    );
    this.cruise = false;
  }

  /** Whether cruise assist is flying the ship. */
  public isCruising(): boolean {
    return this.cruise;
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (this.held.delete(event.code)) event.stopImmediatePropagation();
  };

  /** Stable ID of the actor controlled by this view. */
  get actorId(): string {
    return this.ship.id;
  }

  /** Hull loss is handled by the active host. */
  get destroyed(): boolean {
    return this.ship.vitals.armor <= 0;
  }

  get towReady(): boolean {
    return flightTowReady(this.state, this.ship);
  }

  /** Update geometry from the host before replaying motion. */
  public updateRocks(rocks: FlightRock[]): void {
    this.state.rocks = rocks;
    this.view.setRocks(rocks);
  }

  /** Keyframe births and removals maintain the client's cosmetic shot set. */
  public updateObjects({
    tick,
    upserts,
    removed,
    reset,
    rocks,
    rockRemovals,
    salvage,
    status,
  }: FlightObjects): void {
    if (rocks && rockRemovals) {
      const removedIds = new Set(rockRemovals);
      this.updateRocks(
        this.state.rocks
          .filter(
            (rock) => rock.rockId === undefined || !removedIds.has(rock.rockId),
          )
          .concat(rocks),
      );
    }
    if (salvage)
      this.state.salvage = salvage.map((item) => ({ ...item, cargo: {} }));
    if (status) this.sceneStatus = status;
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
    if (
      this.cruise &&
      (this.ship.vitals.warningUntil > this.state.tick ||
        (this.ship.vitals.damagedAt >= 0 &&
          this.state.tick - this.ship.vitals.damagedAt < 120) ||
        Math.hypot(
          this.ship.x - this.currentDock.x,
          this.ship.y - this.currentDock.y,
        ) < 340)
    )
      this.cruise = false;
    const guided = this.cruise || this.touchHeading !== undefined;
    const heading =
      this.touchHeading ??
      Math.atan2(
        this.currentDock.y - this.ship.y,
        this.currentDock.x - this.ship.x,
      );
    const angle = Math.atan2(
      Math.sin(heading - this.ship.heading),
      Math.cos(heading - this.ship.heading),
    );
    const controls: FlightControls = {
      turn: guided
        ? Math.abs(angle) < 0.07
          ? 0
          : angle > 0
            ? 1
            : -1
        : axis(this.pressed("flightLeft"), this.pressed("flightRight")),
      thrust: guided
        ? Math.abs(angle) < 0.45
          ? 1
          : 0
        : axis(this.pressed("flightReverse"), this.pressed("flightForward")),
      brake: this.pressed("flightBrake"),
      primary: this.pressed("flightGuns"),
      secondary: this.pressed("flightMissile"),
      utility: this.pressed("flightUtility"),
      scan: this.pressed("flightScan"),
      scoop: this.pressed("flightScoop"),
      tow: this.pressed("flightTow"),
      practice: this.pressed("flightPractice"),
    };
    if (!this.sendInputs) {
      this.inputs.set(this.ship.id, controls);
      stepFlight(this.state, this.inputs);
      this.playFeedback();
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
    this.state.tick = tick;
    stepFlightShip(this.state, this.ship, sample);
    this.state.tick = this.serverTick;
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
    this.playFeedback();
    this.ship.practice = local.practice;
    this.ship.outfits = local.outfits;
    this.ship.hostile = local.hostile;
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

  /** Engine effort from 0 to 1, for the engine sound. */
  public getThrust(): number {
    return Math.abs(this.ship.thrusting);
  }

  /** How threatened the pilot is, from 0 to 1, for the music. */
  public getDanger(): number {
    const { vitals } = this.ship;
    const sinceHit = this.state.tick - vitals.damagedAt;
    if (vitals.damagedAt >= 0 && sinceHit < UNDER_FIRE_TICKS) return 0.9;
    if (vitals.warningUntil > this.state.tick) return 0.7;
    const hunted = this.state.ships.some(
      (ship) =>
        ship !== this.ship &&
        ship.hostile &&
        ship.vitals.armor > 0 &&
        !ship.vitals.cloaked &&
        Math.hypot(ship.x - this.ship.x, ship.y - this.ship.y) < HUNTER_RANGE,
    );
    return hunted ? 0.4 : 0;
  }

  /**
   * Sound for this ship's warnings, hits and shots. Runs after every step and
   * snapshot, not per frame, because a fatal hit ends the flight at once.
   */
  private playFeedback(): void {
    const { vitals } = this.ship;
    const { heard } = this;
    const warning = vitals.warningUntil > this.state.tick;
    if (warning && !this.warned) Sound.play(SoundEffect.SHIP_WARNING);
    this.warned = warning;
    if (vitals.damagedAt > heard.damagedAt) Sound.play(SoundEffect.SHIP_HIT);
    for (const [counter, effect] of WEAPON_SOUNDS)
      if (vitals[counter] !== heard[counter]) Sound.play(effect);
    this.heard = { ...vitals };
  }

  /** Build the Pixi scene for the requested viewport. */
  public render(width: number, height: number, alpha: number): void {
    this.view.update(this.state, this.ship, width, height, alpha);
    if (!this.map.hidden && this.state.tick - this.lastChartTick >= 4) {
      this.drawChart();
      this.lastChartTick = this.state.tick;
    }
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
    const approach = clear
      ? "Cleared to dock"
      : distance <= this.currentDock.radius
        ? "Brake to 32 to dock"
        : `Beacon ${direction} ${distance}`;
    const message = `${HULLS[this.ship.hull].name} · Speed ${speed} · ${approach}${status}`;
    if (this.readout.textContent !== message)
      this.readout.textContent = message;
    if (!this.practice) {
      const cargo =
        this.sceneStatus?.cargo ??
        freightUnits(this.ship.freight) + (this.ship.missionFreight ?? 0);
      const scan =
        this.sceneStatus?.scanning ??
        (this.ship.scanUntil ?? 0) > this.state.tick;
      const tow = this.sceneStatus?.towing ?? this.ship.towAt !== undefined;
      const zone =
        Math.hypot(
          this.ship.x - PRACTICE_ZONE.x,
          this.ship.y - PRACTICE_ZONE.y,
        ) < PRACTICE_ZONE.radius;
      const detail =
        `Hold ${cargo}/${maxCargo(this.ship.hull, this.ship.outfits)}` +
        (scan ? " · Scan active" : "") +
        (tow ? " · Tow en route" : "") +
        (this.cruise ? " · Cruise assist" : "") +
        (zone
          ? this.ship.practice
            ? " · PvP practice active"
            : " · Practice zone · opt in"
          : "");
      if (this.detail.textContent !== detail) this.detail.textContent = detail;
    }
  }

  private drawChart(): void {
    const context = this.map.getContext("2d");
    if (!context) return;
    const width = this.map.width;
    const height = this.map.height;
    const x = (value: number): number =>
      4 + (value / this.state.width) * (width - 8);
    const y = (value: number): number =>
      4 + (value / this.state.height) * (height - 8);
    context.fillStyle = "#2a1b45";
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "#ffe9c2";
    context.beginPath();
    for (const [from, to] of [
      ["baddlar", "lantern"],
      ["lantern", "jenivice"],
      ["baddlar", "xennon"],
      ["xennon", "switchyard"],
    ] as const) {
      context.moveTo(x(FLIGHT_DOCKS[from].x), y(FLIGHT_DOCKS[from].y));
      context.lineTo(x(FLIGHT_DOCKS[to].x), y(FLIGHT_DOCKS[to].y));
    }
    context.stroke();
    context.font = "10px sans-serif";
    for (const id of OPEN_DOCKS) {
      const dock = FLIGHT_DOCKS[id];
      context.fillStyle = id === this.selectedDock ? "#ffc95c" : "#7fd6c2";
      context.fillRect(x(dock.x) - 2, y(dock.y) - 2, 4, 4);
      context.fillText(dock.name, x(dock.x) + 3, y(dock.y) - 4);
    }
    for (const ship of this.state.ships) {
      if (ship.vitals.armor <= 0 || (ship !== this.ship && ship.vitals.cloaked))
        continue;
      if (
        ship !== this.ship &&
        Math.hypot(ship.x - this.ship.x, ship.y - this.ship.y) > 1700
      )
        continue;
      context.fillStyle =
        ship === this.ship ? "#fff4dc" : ship.hostile ? "#ff987b" : "#7abfdb";
      context.fillRect(x(ship.x) - 1, y(ship.y) - 1, 3, 3);
    }
  }

  /** Release flight input and restore the ground presentation owner. */
  public dispose(): void {
    this.abort.abort();
    this.hud.remove();
    this.view.destroy();
  }
}
