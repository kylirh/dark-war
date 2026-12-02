import { resolveCommand } from "../systems/simulation/commands";
import { CommandType } from "../types";
/** Pilot purchase, portal and save integration for the ground spaceport. */
import { describe, expect, it } from "vitest";
import { Game } from "../core/game";
import {
  BADDLAR_TERMINAL,
  SHIPYARD_POSITION,
  SPACEPORT_ENTRANCE,
} from "../core/spaceport-world";
import { portalAt } from "../core/world-space";
import { ItemType, TileType } from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { buyHull, claimFacilityCache, startPilot } from "./pilot-progress";

describe("spaceport ownership", () => {
  it("opens from Baddlar and round-trips an idempotent purchase", () => {
    const game = new Game({ worldSeed: 42 });
    game.reset();
    const outside = game.getState();
    expect(outside.player.itemCounts[ItemType.COIN]).toBe(100);
    expect(outside.tiles.getTile(...SPACEPORT_ENTRANCE)).toBe(
      TileType.STAIRS_DOWN,
    );
    const entrance = portalAt(
      outside.portals,
      { spaceId: "outside", planeId: "surface" },
      ...SPACEPORT_ENTRANCE,
    );
    expect(entrance?.destination.spaceId).toBe(BADDLAR_TERMINAL.spaceId);
    setPositionFromGrid(outside.player, ...SPACEPORT_ENTRANCE);
    resolveCommand(outside, {
      id: "descend",
      source: "PLAYER",
      tick: outside.sim.nowTick,
      actorId: outside.player.id,
      type: CommandType.DESCEND,
      data: { type: "DESCEND" },
      priority: 0,
    });
    expect(outside.pendingPortalId).toBe(entrance?.id);
    game.descend();
    const terminal = game.getState();
    expect(terminal.worldSpaceId).toBe(BADDLAR_TERMINAL.spaceId);
    setPositionFromGrid(
      terminal.player,
      SHIPYARD_POSITION[0],
      SHIPYARD_POSITION[1] + 1,
    );
    buyHull(terminal, terminal.player, "retrowflex");
    buyHull(terminal, terminal.player, "retrowflex");
    startPilot(terminal.player);
    const loaded = new Game();
    loaded.deserialize(game.serialize());
    expect(loaded.getState().player.pilot?.hulls).toEqual(["retrowflex"]);
    expect(loaded.getState().player.itemCounts[ItemType.COIN]).toBeUndefined();
  });

  it("keeps individual salvage claims and blocks buying offsite", () => {
    const game = new Game({ worldSeed: 42 });
    game.reset(1);
    const state = game.getState();
    expect(
      state.signs.some(
        (sign) => sign.definitionId === "spaceport.salvage-cache",
      ),
    ).toBe(true);
    startPilot(state.player);
    claimFacilityCache(state, state.player);
    claimFacilityCache(state, state.player);
    buyHull(state, state.player, "retrowflex");
    expect(state.player.itemCounts[ItemType.COIN]).toBe(200);
    expect(state.player.pilot).toEqual({ hulls: [], salvageClaims: [1] });
  });
});
