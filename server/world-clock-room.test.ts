/** One date per room, whoever is connected and whichever planes are awake. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import { WORLD_START_TICKS } from "../src/engine/core/world-clock";
import { WorldAddress, worldAddressKey } from "../src/engine/core/world-space";
import { EntityKind, SerializedState } from "../src/engine/types";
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

it("shares one steady clock across planes and freezes it in an empty room", async () => {
  vi.useFakeTimers();
  const directory = mkdtempSync(join(tmpdir(), "dark-war-clock-"));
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
