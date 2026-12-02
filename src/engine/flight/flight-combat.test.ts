/** Weapon, warning, and utility regression tests for the shared flight host. */
import { describe, expect, test } from "vitest";
import { FLIGHT_IDLE } from "./flight-controls";
import { HULLS, HullId } from "./flight-content";
import { createFlightShip, FlightState, stepFlight } from "./flight-world";
import { stepProjectiles } from "./flight-combat";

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

  test("a fired shot breaks the Vezrik cloak", () => {
    const state = arena("vezrik");
    stepFlight(state, new Map([["pilot", { ...FLIGHT_IDLE, utility: true }]]));
    expect(state.ships[0].vitals.cloaked).toBe(true);
    stepFlight(state, new Map([["pilot", { ...FLIGHT_IDLE, primary: true }]]));
    expect(state.ships[0].vitals.cloaked).toBe(false);
  });
});
