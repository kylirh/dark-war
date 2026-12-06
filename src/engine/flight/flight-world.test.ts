/** Regression tests for the shared fixed-step flight movement. */
import { describe, expect, it } from "vitest";
import { FlightControls } from "./flight-controls";
import {
  canDock,
  createFlightPractice,
  createFlightSystem,
  launchFlightShip,
  PRACTICE_BEACON,
  stepFlight,
} from "./flight-world";

describe("flight practice physics", () => {
  it("generates a reproducible asteroid field and launches each actor once", () => {
    const world = createFlightSystem(190);
    expect(world.rocks).toEqual(createFlightSystem(190).rocks);
    const ship = launchFlightShip(world, "pilot", "retrowflex", "baddlar");
    expect(ship).toBeDefined();
    expect(
      launchFlightShip(world, "pilot", "retrowflex", "baddlar"),
    ).toBeUndefined();
    const restored = JSON.parse(JSON.stringify(world)) as typeof world;
    expect(restored).toEqual(world);
  });

  it("preserves momentum while turning, then brakes to a complete stop", () => {
    const state = createFlightPractice();
    const ship = state.ships[0];
    const input = new Map<string, FlightControls>([
      [ship.id, { thrust: 1, turn: 0, brake: false }],
    ]);
    for (let step = 0; step < 15; step++) stepFlight(state, input);
    const velocity = [ship.vx, ship.vy];
    const heading = ship.heading;
    input.set(ship.id, { thrust: 0, turn: 1, brake: false });
    for (let step = 0; step < 15; step++) stepFlight(state, input);
    expect([ship.vx, ship.vy]).toEqual(velocity);
    expect(ship.heading).not.toBe(heading);
    input.set(ship.id, { thrust: 0, turn: 0, brake: true });
    for (let step = 0; step < 25; step++) stepFlight(state, input);
    expect(Math.hypot(ship.vx, ship.vy)).toBe(0);
  });

  it("deflects rocks without retaining an overlap and gates docking by speed", () => {
    const state = createFlightPractice();
    const ship = state.ships[0];
    const rock = state.rocks[0];
    ship.x = rock.x - rock.radius - 16;
    ship.y = rock.y;
    ship.vx = 200;
    stepFlight(state, new Map());
    expect(ship.vx).toBeLessThan(0);
    expect(rock.x - ship.x).toBeCloseTo(rock.radius + 15);
    ship.x = PRACTICE_BEACON.x;
    ship.y = PRACTICE_BEACON.y;
    expect(canDock(ship, PRACTICE_BEACON)).toBe(false);
    ship.vx = 0;
    expect(canDock(ship, PRACTICE_BEACON)).toBe(true);
  });
});
