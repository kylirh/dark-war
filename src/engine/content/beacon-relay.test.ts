/** Cabinet rules exercised across every authored circuit. */

import { describe, expect, it } from "vitest";
import {
  RELAY_SECTORS,
  RELAY_WIDTH,
  relayPower,
  relayScore,
  rotateRelayPorts,
  startRelaySector,
  turnRelay,
} from "./beacon-relay";

describe("Beacon Relay", () => {
  it("uses reciprocal ports and never jumps between board edges", () => {
    const tiles: ReturnType<typeof startRelaySector>["tiles"][number][] = [];
    tiles[RELAY_WIDTH - 1] = { kind: "source", ports: 2 | 8 };
    tiles[RELAY_WIDTH] = { kind: "beacon", ports: 8 };
    tiles[RELAY_WIDTH - 2] = { kind: "beacon", ports: 1 };
    expect(relayPower(tiles).lit).toBe(0);
    tiles[RELAY_WIDTH - 2] = { kind: "beacon", ports: 2 };
    expect(relayPower(tiles).lit).toBe(1);
  });

  it("ignores fixed or exhausted tiles and rotates both ways", () => {
    const run = startRelaySector(0);
    const source = run.tiles.findIndex((tile) => tile?.kind === "source");
    const relay = run.tiles.findIndex((tile) => tile?.kind === "relay");
    expect(turnRelay(run, source, 1)).toBe(run);
    const reversed = turnRelay(run, relay, -1);
    expect(turnRelay(reversed, relay, 1).tiles).toEqual(run.tiles);
    expect(reversed.movesLeft).toBe(run.movesLeft - 1);
    const exhausted = { ...run, movesLeft: 0 };
    expect(turnRelay(exhausted, relay, 1)).toBe(exhausted);
    expect(relayScore(exhausted)).toBe(0);
  });

  it.each(RELAY_SECTORS.map((sector, index) => [sector.name, index] as const))(
    "%s starts unsolved and can be completed within its charge budget",
    (_, sector) => {
      const initial = startRelaySector(sector);
      expect(startRelaySector(sector)).toEqual(initial);
      expect(relayScore(initial)).toBe(0);

      // Independently reconstruct the route directions from the authored paths.
      const ports = new Uint8Array(RELAY_WIDTH ** 2);
      for (const route of RELAY_SECTORS[sector].routes) {
        for (let index = 1; index < route.length; index++) {
          const from = route[index - 1];
          const to = route[index];
          ports[from] |= { 1: 2, [-1]: 8, [RELAY_WIDTH]: 4, [-RELAY_WIDTH]: 1 }[
            to - from
          ]!;
          ports[to] |= { 1: 8, [-1]: 2, [RELAY_WIDTH]: 1, [-RELAY_WIDTH]: 4 }[
            to - from
          ]!;
        }
      }

      let run = initial;
      for (let index = 0; index < ports.length && !relayScore(run); index++) {
        const tile = run.tiles[index];
        if (tile?.kind !== "relay") continue;
        const direction =
          rotateRelayPorts(tile.ports, -1) === ports[index] ? -1 : 1;
        for (
          let turn = 0;
          turn < 2 && run.tiles[index]?.ports !== ports[index];
          turn++
        ) {
          run = turnRelay(run, index, direction);
        }
      }
      expect(relayScore(run)).toBeGreaterThan(1000);
      expect(
        turnRelay(
          run,
          run.tiles.findIndex((tile) => tile?.kind === "relay"),
          1,
        ),
      ).toBe(run);
    },
  );
});
