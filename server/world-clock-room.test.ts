/** One date per room, whoever is connected and whichever planes are awake. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { WATER_DURATION } from "../src/engine/content/crop-defs";
import { Game } from "../src/engine/core/game";
import {
  getWorldTime,
  setWorldTime,
  WORLD_START_TICKS,
} from "../src/engine/core/world-clock";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../src/engine/core/world-semantics";
import { WorldAddress, worldAddressKey } from "../src/engine/core/world-space";
import { SIM_DT_MS } from "../src/engine/systems/simulation/constants";
import { useFarmItem } from "../src/engine/systems/simulation/farming";
import {
  EntityKind,
  ItemType,
  ONLINE_TIME_SCALE,
  SerializedState,
} from "../src/engine/types";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import { applyStateDelta, StateDelta } from "../src/net/state-delta";
import { RoomSession } from "./multiplayer-server";

class RoomClient {
  state?: SerializedState;
  readonly socket = {
    readyState: WebSocket.OPEN,
    send: (raw: string): void => {
      const message = JSON.parse(raw) as
        | { type: "state_full"; state: SerializedState }
        | { type: "state_delta"; delta: StateDelta };
      if (message.type === "state_full") this.state = message.state;
      if (message.type === "state_delta" && this.state)
        this.state = applyStateDelta(this.state, message.delta);
    },
  } as WebSocket;

  constructor(
    readonly room: RoomSession,
    pilot: string,
  ) {
    room.addClient(this.socket, "Neighbor", pilot.repeat(64));
  }

  send(message: object): void {
    this.room.handleMessage(this.socket, Buffer.from(JSON.stringify(message)));
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function captureRoomGames(): Map<string, Game> {
  vi.useFakeTimers();
  const games = new Map<string, Game>();
  const reset = Game.prototype.resetToWorld;
  vi.spyOn(Game.prototype, "resetToWorld").mockImplementation(function (
    this: Game,
    address: WorldAddress,
  ): void {
    reset.call(this, address);
    this.getState().entityManager.destroyWhere(
      (entity) => entity.kind !== EntityKind.PLAYER,
    );
    games.set(worldAddressKey(address), this);
  });
  return games;
}

it("shares one steady clock across planes and freezes it in an empty room", async () => {
  const games = captureRoomGames();
  const directory = mkdtempSync(join(tmpdir(), "dark-war-clock-"));
  try {
    const room = new RoomSession("clock", () => {}, directory);
    const host = new RoomClient(room, "a");
    host.send({ type: "start_game" });
    const begin = host.state!.clock.ticks;
    expect(begin).toBeGreaterThanOrEqual(WORLD_START_TICKS);
    vi.advanceTimersByTime(10_000);
    const alone = host.state!.clock.ticks - begin;
    expect(alone).toBe(160);

    const surface = games.get("outside/surface")!;
    const resident = surface.getPlayerById(host.state!.player.id)!;
    setPositionFromGrid(resident, ...surface.getState().stairsDown);
    host.send({ type: "action", action: { type: "DESCEND" } });
    vi.advanceTimersByTime(50);
    expect(host.state!.worldPlaneId).toBe("floor-1");

    // A second player keeps the surface awake, and the floor rests at 8x.
    const guest = new RoomClient(room, "b");
    vi.advanceTimersByTime(50);
    expect(guest.state!.worldSpaceId).toBe("outside");
    resident.hp = 1;
    resident.resting = true;
    const before = host.state!.clock.ticks;
    vi.advanceTimersByTime(10_000);
    expect(host.state!.clock.ticks - before).toBe(alone);
    expect(guest.state!.clock).toEqual(host.state!.clock);

    room.removeClient(guest.socket);
    room.removeClient(host.socket);
    const closed = surface.getState().clock.ticks;
    vi.advanceTimersByTime(120_000);
    expect(surface.getState().clock.ticks).toBe(closed);
    await room.checkpoint();

    const restored = new RoomSession("clock", () => {}, directory);
    const returning = new RoomClient(restored, "a");
    returning.send({ type: "start_game" });
    expect(returning.state!.clock.ticks).toBeGreaterThanOrEqual(closed);
    expect(returning.state!.clock.ticks).toBeLessThan(closed + 5);
    await restored.shutdown();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("freezes surface crops only while everyone is downstairs and resumes without catch-up", async () => {
  const games = captureRoomGames();
  const room = new RoomSession("garden-clock", () => {});
  try {
    const host = new RoomClient(room, "a");
    host.send({ type: "start_game" });
    const surface = games.get("outside/surface")!;
    const state = surface.getState();
    const player = surface.getPlayerById(host.state!.player.id)!;
    const plane = state.worldPlane;
    const x = player.gridX + 1;
    const y = player.gridY;
    for (let row = y - 1; row <= y + 1; row++) {
      for (let col = x - 1; col <= x + 1; col++) {
        plane.editCell(col, row, {
          ground: GroundType.GRASS,
          structure: StructureType.NONE,
          fixture: FixtureType.NONE,
          elevation: 0,
        });
      }
    }
    useFarmItem(state, player, ItemType.HOE, x, y);
    useFarmItem(state, player, ItemType.CORN_SEED, x, y);
    useFarmItem(state, player, ItemType.WATERING_CAN, x, y);

    // Leave a partial farming second on the surface and cross midnight away.
    setWorldTime(state.clock, 0, 23.95);
    vi.advanceTimersByTime(500);
    const index = plane.indexFor(x, y);
    const plot = structuredClone(plane.plots.get(index)!);
    const fraction = plane.farmSubsecondTicks;
    const groundTick = state.sim.nowTick;
    const clockTick = state.clock.ticks;
    expect(fraction).toBeGreaterThan(0);
    expect(plot).toMatchObject({
      wetSeconds: WATER_DURATION,
      crop: { stage: "seed", growthSeconds: 0 },
    });

    // At normal speed an occupied surface takes one step per room clock tick.
    // Both active intervals together stay within corn's first growth stage.
    function expectSurfaceSteps(steps: number): void {
      const ticksPerSecond = 1000 / SIM_DT_MS;
      const seconds = Math.floor((fraction + steps) / ticksPerSecond);
      expect(state.sim.nowTick - groundTick).toBe(steps);
      expect(plane.farmSubsecondTicks).toBe(
        (fraction + steps) % ticksPerSecond,
      );
      expect(plane.plots.get(index)).toEqual({
        wetSeconds: plot.wetSeconds - seconds,
        crop: { ...plot.crop, growthSeconds: seconds },
      });
    }

    const gapMs = 5_000;
    setPositionFromGrid(player, ...state.stairsDown);
    host.send({ type: "action", action: { type: "DESCEND" } });
    expect(state.players).toHaveLength(0);
    vi.advanceTimersByTime(gapMs);
    expect(host.state!.worldPlaneId).toBe("floor-1");
    expect(host.state!.clock.ticks).toBe(state.clock.ticks);
    expect(state.clock.ticks - clockTick).toBe(
      (gapMs * ONLINE_TIME_SCALE) / SIM_DT_MS,
    );
    expect(getWorldTime(state).day).toBe(1);
    expectSurfaceSteps(0);

    const wakeTick = state.clock.ticks;
    host.send({ type: "action", action: { type: "ASCEND" } });
    expectSurfaceSteps(0);
    vi.advanceTimersByTime(250);
    expect(host.state!.worldPlaneId).toBe("surface");
    expectSurfaceSteps(state.clock.ticks - wakeTick);
    // The saved fraction makes the first crop second due during this window.
    vi.advanceTimersByTime(750);
    const resumed = state.clock.ticks - wakeTick;
    expect(resumed).toBe((1_000 * ONLINE_TIME_SCALE) / SIM_DT_MS);
    expectSurfaceSteps(resumed);

    // Repeat the same absence with a guest staying on the surface.
    const guest = new RoomClient(room, "b");
    const before = state.clock.ticks;
    host.send({ type: "action", action: { type: "DESCEND" } });
    vi.advanceTimersByTime(gapMs);
    expect(host.state!.worldPlaneId).toBe("floor-1");
    expect(guest.state!.worldPlaneId).toBe("surface");
    const occupied = state.clock.ticks - before;
    expect(occupied).toBe(wakeTick - clockTick);
    expectSurfaceSteps(resumed + occupied);
  } finally {
    await room.shutdown();
  }
});
