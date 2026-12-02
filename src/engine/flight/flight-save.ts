/** Validate restored flight state before attaching it to either host. */
import { HULLS } from "./flight-content";
import type { FlightShip, FlightState } from "./flight-world";

const finite = (values: readonly unknown[]): boolean =>
  values.every(Number.isFinite);

export function validSavedShip(
  ship: FlightShip | undefined,
): ship is FlightShip {
  return (
    !!ship &&
    typeof ship.id === "string" &&
    ship.id.length > 0 &&
    ship.id.length <= 64 &&
    Object.prototype.hasOwnProperty.call(HULLS, ship.hull) &&
    !!ship.vitals &&
    finite([
      ship.x,
      ship.y,
      ship.vx,
      ship.vy,
      ship.heading,
      ship.previousX,
      ship.previousY,
      ship.previousHeading,
      ship.vitals.armor,
      ship.vitals.shield,
      ship.vitals.energy,
      ship.vitals.heat,
      ship.vitals.missiles,
    ]) &&
    ship.vitals.armor >= 0 &&
    ship.vitals.shield >= 0 &&
    (ship.freight === undefined ||
      Object.values(ship.freight).every(
        (count) => Number.isSafeInteger(count) && count >= 0 && count <= 128,
      ))
  );
}

export function validFlightSave(
  world: FlightState | undefined,
): world is FlightState {
  return (
    !!world &&
    Number.isSafeInteger(world.tick) &&
    world.tick >= 0 &&
    finite([world.width, world.height]) &&
    world.width > 30 &&
    world.height > 30 &&
    world.width <= 32000 &&
    world.height <= 32000 &&
    Array.isArray(world.ships) &&
    world.ships.length <= 1024 &&
    new Set(world.ships.map((ship) => ship?.id)).size === world.ships.length &&
    world.ships.every(validSavedShip) &&
    Array.isArray(world.rocks) &&
    world.rocks.length <= 1024 &&
    world.rocks.every(
      (rock) =>
        rock &&
        finite([rock.x, rock.y, rock.radius]) &&
        rock.radius > 0 &&
        rock.radius < 1000,
    ) &&
    (world.projectiles === undefined ||
      (Array.isArray(world.projectiles) &&
        world.projectiles.length <= 1024 &&
        world.projectiles.every(
          (shot) =>
            shot &&
            finite([shot.id, shot.x, shot.y, shot.vx, shot.vy, shot.expires]),
        ))) &&
    (world.salvage === undefined ||
      (Array.isArray(world.salvage) &&
        world.salvage.length <= 128 &&
        world.salvage.every(
          (crate) =>
            crate &&
            crate.cargo &&
            finite([crate.id, crate.x, crate.y, crate.expires]),
        )))
  );
}
