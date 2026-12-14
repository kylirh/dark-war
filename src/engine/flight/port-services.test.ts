/** Ground economy, bounded walking routes, and save tests for the new ports. */
import { FixtureType } from "../core/world-semantics";
import { describe, expect, it } from "vitest";
import { createFlightDestination } from "../core/flight-destination-worlds";
import { Game } from "../core/game";
import { ItemType, Player } from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { FLIGHT_DOCKS } from "./flight-content";
import { portOptions, runPortService, tickPortDemand } from "./port-services";
import { buyHull, giveCoins } from "./pilot-progress";

function beside(player: Player, sign: { x: number; y: number }): void {
  setPositionFromGrid(player, sign.x, sign.y + 1);
}

describe("flight port services", () => {
  it("lands, pays the free courier once, and saves the restored greenhouse", () => {
    const game = new Game({ worldSeed: 83 });
    game.resetToWorld(FLIGHT_DOCKS.baddlar.address);
    const terminal = game.getState();
    beside(terminal.player, { x: 15, y: 11 });
    expect(buyHull(terminal, terminal.player, "retrowflex")).toContain("ready");
    beside(terminal.player, { x: 18, y: 11 });
    const accept = portOptions(terminal.player, "baddlar:market-baddlar").find(
      ({ action }) => action.service === "accept",
    )!;
    expect(runPortService(terminal, terminal.player, accept.action)).toContain(
      "Freight loaded",
    );

    expect(
      game.visitGroundWorld({
        ...FLIGHT_DOCKS.jenivice.address,
        entry: "start",
      }),
    ).toBe(true);
    const surface = game.getState();
    beside(surface.player, { x: 34, y: 22 });
    const deliver = portOptions(
      surface.player,
      "jenivice:market-jenivice",
    ).find(({ action }) => action.service === "deliver")!;
    expect(runPortService(surface, surface.player, deliver.action)).toContain(
      "Delivery complete",
    );
    expect(runPortService(surface, surface.player, deliver.action)).toContain(
      "unavailable",
    );
    beside(surface.player, { x: 32, y: 10 });
    const repair = portOptions(surface.player, "jenivice:greenhouse")[0];
    expect(runPortService(surface, surface.player, repair.action)).toContain(
      "irrigated",
    );
    const restored = new Game();
    restored.deserialize(game.serialize());
    expect(restored.getState().player.pilot).toMatchObject({
      courier: "delivered",
      greenhouseRepaired: true,
      cargo: { filters: 0 },
    });
    expect(restored.getState().player.itemCounts[ItemType.COIN]).toBe(20);
    expect(restored.getState().worldSpaceId).toBe("jenivice");
    const plane = restored.getState().worldPlane;
    expect(plane.layers.fixture[28 + 9 * plane.width]).toBe(
      FixtureType.FLOWERS,
    );
  });

  it("isolates premium demand, rejects stale prices, and refills on occupied port ticks", () => {
    const game = new Game({ mode: "online", worldSeed: 83 });
    game.resetToWorld(FLIGHT_DOCKS.jenivice.address);
    const state = game.getState();
    const a = game.addNetworkPlayer("a");
    const b = game.addNetworkPlayer("b");
    for (const player of [a, b]) {
      player.pilot = {
        hulls: ["retrowflex"],
        salvageClaims: [],
        cargo: { filters: 6 },
      };
      giveCoins(player, 10);
      beside(player, { x: 34, y: 22 });
    }
    const quote = (player: Player): number =>
      portOptions(player, "jenivice:market-jenivice").find(
        ({ action }) => action.service === "sell",
      )!.action.total!;
    const order = {
      type: "PORT_SERVICE",
      signId: "jenivice:market-jenivice",
      service: "sell",
      commodity: "filters",
      total: 8,
    } as const;
    for (let count = 0; count < 4; count++)
      expect(runPortService(state, a, order)).toContain("Sold");
    expect(quote(a)).toBe(5);
    expect(quote(b)).toBe(8);
    expect(runPortService(state, a, order)).toContain("total changed");
    for (let tick = 0; tick < 1200; tick++) tickPortDemand(state);
    expect(quote(a)).toBe(8);
    expect(a.pilot?.cargo?.filters).toBe(2);
    expect(b.pilot?.cargo?.filters).toBe(6);
  });

  it("refuses an order the desk did not post to a standing, living pilot", () => {
    const game = new Game({ worldSeed: 83 });
    game.resetToWorld(FLIGHT_DOCKS.jenivice.address);
    const state = game.getState();
    const player = state.player;
    player.pilot = { hulls: ["retrowflex"], salvageClaims: [] };
    const coins = player.itemCounts[ItemType.COIN] ?? 0;
    const relay = { x: 8, y: 15 };
    const survey = portOptions(player, "jenivice:solar-relay")[0];
    expect(survey.disabled).toBeFalsy();

    beside(player, { x: 55, y: 15 });
    expect(runPortService(state, player, survey.action)).toContain(
      "Stand beside",
    );

    beside(player, relay);
    const hp = player.hp;
    player.hp = 0;
    expect(runPortService(state, player, survey.action)).toContain(
      "Stand beside",
    );
    player.hp = hp;
    expect(player.itemCounts[ItemType.COIN] ?? 0).toBe(coins);

    expect(runPortService(state, player, survey.action)).toContain(
      "Survey recorded",
    );
    expect(player.itemCounts[ItemType.COIN]).toBe(coins + 5);
    expect(player.pilot.surveyed).toEqual(["jenivice:solar-relay"]);

    expect(runPortService(state, player, survey.action)).toContain(
      "unavailable",
    );
    expect(player.itemCounts[ItemType.COIN]).toBe(coins + 5);
    expect(player.pilot.surveyed).toEqual(["jenivice:solar-relay"]);
  });

  it("routes each Xennon fixture to its own single order", () => {
    const player = new Game({ worldSeed: 83 }).getState().player;
    player.pilot = {
      hulls: ["retrowflex"],
      salvageClaims: [],
      cargo: { seals: 1 },
    };
    const tram = portOptions(player, "xennon:moon-tram");
    expect(tram.map(({ action }) => action.service)).toEqual(["repair"]);
    expect(tram[0].disabled).toBeFalsy();
    expect(
      portOptions(player, "xennon:moon-relay").map((o) => o.action.service),
    ).toEqual(["survey"]);
  });

  it("repairs each surface fixture on its own, across planes", () => {
    const game = new Game({ worldSeed: 83 });
    game.resetToWorld(FLIGHT_DOCKS.jenivice.address);
    const jenivice = game.getState();
    jenivice.player.pilot = {
      hulls: ["retrowflex"],
      salvageClaims: [],
      cargo: { ceramics: 1, seals: 1 },
    };
    // The bridge and the tram are surface repairs on different planes, so one
    // record must not retire the other. Coordinates are the signs' own, from
    // createFlightDestination.
    beside(jenivice.player, { x: 49, y: 14 });
    expect(
      runPortService(
        jenivice,
        jenivice.player,
        portOptions(jenivice.player, "jenivice:meltwater-bridge")[0].action,
      ),
    ).toContain("meltwater bridge is open");
    expect(jenivice.player.pilot.surfaceRepairs).toEqual([
      "jenivice:meltwater-bridge",
    ]);
    // The bridge spends ceramics; the tram's seals are untouched.
    expect(jenivice.player.pilot.cargo).toEqual({ ceramics: 0, seals: 1 });
    expect(
      portOptions(jenivice.player, "jenivice:meltwater-bridge")[0].disabled,
    ).toBe(true);

    expect(
      game.visitGroundWorld({ ...FLIGHT_DOCKS.xennon.address, entry: "start" }),
    ).toBe(true);
    const xennon = game.getState();
    // The tram's own order is still open after the bridge is recorded.
    const tram = portOptions(xennon.player, "xennon:moon-tram")[0];
    expect(tram.disabled).toBe(false);
    beside(xennon.player, { x: 8, y: 15 });
    expect(runPortService(xennon, xennon.player, tram.action)).toContain(
      "tram signal lights are running",
    );
    const pilot = xennon.player.pilot!;
    expect(pilot.surfaceRepairs).toEqual([
      "jenivice:meltwater-bridge",
      "xennon:moon-tram",
    ]);
    expect(pilot.cargo).toEqual({ ceramics: 0, seals: 0 });
    expect(portOptions(xennon.player, "xennon:moon-tram")[0].disabled).toBe(
      true,
    );
  });

  it("surveys each Jenivice relay on its own, beacon included", () => {
    const game = new Game({ worldSeed: 83 });
    game.resetToWorld(FLIGHT_DOCKS.jenivice.address);
    const state = game.getState();
    const player = state.player;
    player.pilot = { hulls: ["retrowflex"], salvageClaims: [] };
    // Both are survey desks on the same plane, so one record must not retire
    // the other. Coordinates are the signs' own, from createFlightDestination.
    const relay = { x: 8, y: 15 };
    const beacon = { x: 55, y: 15 };

    const beaconOrder = portOptions(player, "jenivice:weather-beacon");
    expect(beaconOrder.map(({ action }) => action.service)).toEqual(["survey"]);
    expect(beaconOrder[0].disabled).toBeFalsy();

    beside(player, relay);
    expect(
      runPortService(
        state,
        player,
        portOptions(player, "jenivice:solar-relay")[0].action,
      ),
    ).toContain("Survey recorded");
    expect(player.pilot.surveyed).toEqual(["jenivice:solar-relay"]);

    // The beacon's own order is still open after the relay is recorded.
    expect(portOptions(player, "jenivice:weather-beacon")[0].disabled).toBe(
      false,
    );
    beside(player, beacon);
    expect(
      runPortService(
        state,
        player,
        portOptions(player, "jenivice:weather-beacon")[0].action,
      ),
    ).toContain("Survey recorded");
    expect(player.pilot.surveyed).toEqual([
      "jenivice:solar-relay",
      "jenivice:weather-beacon",
    ]);
    expect(portOptions(player, "jenivice:weather-beacon")[0].disabled).toBe(
      true,
    );
  });

  it.each(["jenivice", "xennon", "switchyard", "lantern"] as const)(
    "provides a walking route to each %s console",
    (dock) => {
      const { worldPlane, start, width, height, signs } =
        createFlightDestination(dock);
      const visited = new Set<string>();
      const pending = [start];
      while (pending.length) {
        const [x, y] = pending.pop()!;
        if (visited.has(`${x},${y}`) || !worldPlane.passable(x, y)) continue;
        visited.add(`${x},${y}`);
        if (x > 0) pending.push([x - 1, y]);
        if (x < width - 1) pending.push([x + 1, y]);
        if (y > 0) pending.push([x, y - 1]);
        if (y < height - 1) pending.push([x, y + 1]);
      }
      for (const { x, y } of signs)
        expect(
          [
            [x - 1, y],
            [x + 1, y],
            [x, y - 1],
            [x, y + 1],
          ].some(([cx, cy]) => visited.has(`${cx},${cy}`)),
        ).toBe(true);
      expect([...visited].some((key) => key.startsWith("0,"))).toBe(false);
    },
  );
});
