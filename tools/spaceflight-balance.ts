/** Scripted screening of every stock and fitted hull pair in mirrored scenarios. */
import { HULLS, HullId } from "../src/engine/flight/flight-content";
import {
  FLIGHT_IDLE,
  FlightControls,
} from "../src/engine/flight/flight-controls";
import { maxShield } from "../src/engine/flight/flight-equipment";
import { PRACTICE_ZONE } from "../src/engine/flight/flight-ecology";
import {
  createFlightShip,
  FlightShip,
  FlightState,
  stepFlight,
} from "../src/engine/flight/flight-world";

const HULLS_IN_TEST = Object.keys(HULLS) as HullId[];
const SCENARIOS = ["brawl", "kite", "escape"] as const;
type Scenario = (typeof SCENARIOS)[number];

function intent(
  ship: FlightShip,
  other: FlightShip,
  scenario: Scenario,
  retreat: boolean,
  tick: number,
): FlightControls {
  const dx = other.x - ship.x;
  const dy = other.y - ship.y;
  const distance = Math.hypot(dx, dy);
  const fleeing = retreat || (scenario === "kite" && distance < 190);
  const bearing = Math.atan2(dy + other.vy * 0.23, dx + other.vx * 0.23);
  const goal = bearing + (fleeing ? Math.PI : 0);
  const angle = Math.atan2(
    Math.sin(goal - ship.heading),
    Math.cos(goal - ship.heading),
  );
  const closing = scenario === "brawl" ? 115 : 255;
  return {
    ...FLIGHT_IDLE,
    turn: Math.abs(angle) < 0.044 ? 0 : angle > 0 ? 1 : -1,
    thrust: Math.abs(angle) < 0.75 && (fleeing || distance > closing) ? 1 : 0,
    brake: !fleeing && distance < closing - 27,
    primary: !fleeing && Math.abs(angle) < 0.16 && distance < 660,
    secondary: !fleeing && Math.abs(angle) < 0.25 && distance < 605,
    utility: tick % 285 === 12 && (ship.hull !== "vezrik" || retreat),
  };
}
function match(
  left: HullId,
  right: HullId,
  scenario: Scenario,
  seed: number,
  fitted: boolean,
): string {
  const { x, y, radius } = PRACTICE_ZONE;
  const start = 108 + (seed % 61);
  const a = createFlightShip("a", left, x - start, y - 11, 0);
  const b = createFlightShip("b", right, x + start, y + 11, Math.PI);
  const state: FlightState = {
    width: 16000,
    height: 12000,
    tick: 0,
    combat: true,
    ships: [a, b],
    rocks:
      seed % 2
        ? [
            { x: x + 37, y: y - 74, radius: 23 },
            { x: x - 22, y: y + 96, radius: 27 },
          ]
        : [],
  };
  for (const ship of state.ships) {
    if (fitted)
      ship.outfits =
        ship.hull === "retrowflex" || ship.hull === "dromvok"
          ? ["vanes", "shield"]
          : ["sink", "vanes"];
    ship.vitals.shield = maxShield(ship);
    ship.practice = true;
  }
  for (let tick = 0; tick < 1800; tick++) {
    const inputs = new Map([
      ["a", intent(a, b, scenario, scenario === "escape", tick)],
      ["b", intent(b, a, scenario, false, tick)],
    ]);
    stepFlight(state, inputs);
    if (a.practiceWins) return "a";
    if (b.practiceWins) return "b";
    const escaped = Math.hypot(a.x - x, a.y - y) > radius;
    const pursued = Math.hypot(b.x - x, b.y - y) > radius;
    if (scenario === "escape" && escaped) return "escape";
    if (escaped || pursued) return "draw";
  }
  return "draw";
}

for (const fitted of [false, true]) {
  const results = Object.fromEntries(
    HULLS_IN_TEST.map((id) => [
      id,
      { wins: 0, losses: 0, draws: 0, escapes: 0, failedEscapes: 0 },
    ]),
  );
  for (let i = 0; i < HULLS_IN_TEST.length; i++)
    for (let j = i + 1; j < HULLS_IN_TEST.length; j++)
      for (const scenario of SCENARIOS)
        for (const seed of [3, 15, 47])
          for (const [a, b] of [
            [HULLS_IN_TEST[i], HULLS_IN_TEST[j]],
            [HULLS_IN_TEST[j], HULLS_IN_TEST[i]],
          ]) {
            const result = match(a, b, scenario, seed, fitted);
            if (scenario === "escape") {
              results[a][result === "escape" ? "escapes" : "failedEscapes"]++;
              continue;
            }
            if (result === "a" || result === "b") {
              results[result === "a" ? a : b].wins++;
              results[result === "a" ? b : a].losses++;
            } else {
              results[a].draws++;
              results[b].draws++;
            }
          }
  console.log(JSON.stringify({ fitted, results }, null, 2));
}
