/** Weapon, warning, and utility regression tests for the shared flight host. */
import { describe, expect, test } from "vitest";
import { FLIGHT_IDLE } from "./flight-controls";
import { FLIGHT_DOCKS, HULLS, HullId } from "./flight-content";
import { createFlightShip, FlightState, stepFlight } from "./flight-world";
import { inProtectedAirspace, stepProjectiles } from "./flight-combat";
import { inShippingLane, TRAFFIC_ROUTES } from "./flight-ecology";

function arena(hull: HullId = "retrowflex"): FlightState {
  return {
    combat: true,
    width: 2000,
    height: 1500,
    tick: 0,
    rocks: [],
    ships: [
      createFlightShip("pilot", hull, 300, 500),
      {
        ...createFlightShip("raider", "tarkoz", 580, 500, Math.PI),
        hostile: true,
      },
    ],
  };
}

/** A hostile bullet one step short of a ship standing still at `x`, `y`. */
function sanctuary(x: number, y: number): FlightState {
  return {
    combat: true,
    width: 16000,
    height: 12000,
    tick: 600,
    rocks: [],
    ships: [createFlightShip("pilot", "retrowflex", x, y)],
  };
}

function snipe(state: FlightState): void {
  const [target] = state.ships;
  state.projectiles = [
    {
      id: 1,
      type: "bullet",
      ownerId: "raider",
      hostile: true,
      x: target.x + 20,
      y: target.y,
      vx: -800,
      vy: 0,
      damage: 20,
      born: state.tick,
      expires: state.tick + 120,
    },
  ];
  stepProjectiles(state);
}

describe("flight combat", () => {
  test.each(Object.keys(HULLS) as HullId[])(
    "%s fires guns and can acquire and fire a missile",
    (hull) => {
      const state = arena(hull);
      const inputs = new Map([
        ["pilot", { ...FLIGHT_IDLE, primary: true, secondary: true }],
      ]);
      stepFlight(state, inputs);
      expect(state.projectiles?.some(({ type }) => type === "bullet")).toBe(
        true,
      );
      for (let step = 1; step < 33; step++) stepFlight(state, inputs);
      expect(state.projectiles?.some(({ type }) => type === "missile")).toBe(
        true,
      );
      expect(state.ships[0].vitals.missiles).toBe(5);
    },
  );

  test("blocks an unannounced hit and grants time to react", () => {
    const state = arena();
    function impact(): void {
      state.projectiles = [
        {
          id: 1,
          type: "bullet",
          ownerId: "raider",
          hostile: true,
          x: 320,
          y: 500,
          vx: -800,
          vy: 0,
          damage: 20,
          born: 0,
          expires: 120,
        },
      ];
      stepProjectiles(state);
    }
    impact();
    expect(state.ships[0].vitals.shield).toBe(HULLS.retrowflex.shield);
    expect(state.ships[0].vitals.warningUntil).toBe(48);
    state.tick = 47;
    impact();
    expect(state.ships[0].vitals.shield).toBe(HULLS.retrowflex.shield);
    state.tick = 48;
    impact();
    expect(state.ships[0].vitals.shield).toBe(HULLS.retrowflex.shield - 20);
  });

  test("a swept hit reaches the first body and a rock blocks it first", () => {
    const state = arena();
    state.rocks.push({ x: 440, y: 500, radius: 14 });
    state.projectiles = [
      {
        id: 1,
        type: "bullet",
        ownerId: "pilot",
        hostile: false,
        x: 400,
        y: 500,
        vx: 12000,
        vy: 0,
        damage: 20,
        born: 0,
        expires: 120,
      },
    ];
    stepProjectiles(state);
    expect(state.projectiles).toEqual([]);
    expect(state.ships[1].vitals.shield).toBe(HULLS.tarkoz.shield);
  });

  test("a hostile shot never reaches a ship inside dock airspace", () => {
    // Every dock is a traffic-route endpoint, so park clear of its lane to
    // leave the airspace rule as the only thing that can stop the bullet.
    const dock = FLIGHT_DOCKS.baddlar;
    const [, lane] = TRAFFIC_ROUTES[0];
    const away = Math.atan2(dock.y - lane.y, dock.x - lane.x);
    const x = dock.x + Math.cos(away) * 120;
    const y = dock.y + Math.sin(away) * 120;
    expect(inProtectedAirspace(x, y)).toBe(true);
    expect(inShippingLane(x, y)).toBe(false);
    const state = sanctuary(x, y);
    const [docked] = state.ships;
    snipe(state);
    expect(docked.vitals.warningUntil).toBe(0);
    expect(docked.vitals.threats).toBeUndefined();
    state.tick = 700;
    snipe(state);
    expect(docked.vitals.shield).toBe(HULLS.retrowflex.shield);
    expect(docked.vitals.armor).toBe(HULLS.retrowflex.armor);
  });

  test("a hostile shot cannot damage a ship inside a shipping lane", () => {
    const [from, to] = TRAFFIC_ROUTES[0];
    const state = sanctuary((from.x + to.x) / 2, (from.y + to.y) / 2);
    const [hauler] = state.ships;
    snipe(state);
    expect(hauler.vitals.warningUntil).toBe(0);
    state.tick = 700;
    snipe(state);
    expect(hauler.vitals.shield).toBe(HULLS.retrowflex.shield);
    expect(hauler.vitals.armor).toBe(HULLS.retrowflex.armor);
  });

  test("a fired shot breaks the Vezrik cloak", () => {
    const state = arena("vezrik");
    stepFlight(state, new Map([["pilot", { ...FLIGHT_IDLE, utility: true }]]));
    expect(state.ships[0].vitals.cloaked).toBe(true);
    stepFlight(state, new Map([["pilot", { ...FLIGHT_IDLE, primary: true }]]));
    expect(state.ships[0].vitals.cloaked).toBe(false);
  });
});
