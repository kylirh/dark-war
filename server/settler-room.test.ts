/** Two players share one settlement, and a restarted room keeps its habits. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import { setWorldTime } from "../src/engine/core/world-clock";
import { EntityKind, Monster, SerializedState } from "../src/engine/types";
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

  constructor(room: RoomSession, pilot: string) {
    room.addClient(this.socket, "Neighbor", pilot.repeat(64));
    room.handleMessage(
      this.socket,
      Buffer.from(JSON.stringify({ type: "start_game" })),
    );
  }

  bram(): Monster {
    return this.state!.entities.find(
      (entity) => entity.kind === EntityKind.MONSTER && entity.name === "Bram",
    ) as unknown as Monster;
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows both players the same sleeping settler, before and after a restart", async () => {
  vi.useFakeTimers();
  const directory = mkdtempSync(join(tmpdir(), "dark-war-settlers-"));
  const games: Game[] = [];
  const reset = Game.prototype.resetToWorld;
  vi.spyOn(Game.prototype, "resetToWorld").mockImplementation(function (
    this: Game,
    address,
  ): void {
    reset.call(this, address);
    games.push(this);
  });

  try {
    const room = new RoomSession("settlers", () => {}, directory);
    const host = new RoomClient(room, "a");
    const surface = games.find(
      (game) => game.getState().worldPlaneId === "surface",
    )!;
    setWorldTime(surface.getState().clock, 0, 22.5);
    const guest = new RoomClient(room, "b");
    vi.advanceTimersByTime(8_000);

    expect(host.bram().agent?.currentGoal).toBe("sleep");
    expect(host.bram().agent?.activity?.underway).toBe(true);
    expect(guest.bram().agent).toEqual(host.bram().agent);
    expect(guest.bram().needs).toEqual(host.bram().needs);
    const before = host.bram();

    room.removeClient(guest.socket);
    room.removeClient(host.socket);
    await room.checkpoint();
    const restored = new RoomSession("settlers", () => {}, directory);
    const returning = new RoomClient(restored, "a");
    vi.advanceTimersByTime(100);
    const after = returning.bram();
    expect(after.agent?.activity).toMatchObject({
      kind: "sleep",
      underway: true,
    });
    expect([after.worldX, after.worldY]).toEqual([
      before.worldX,
      before.worldY,
    ]);
    expect(after.needs!.energy).toBeCloseTo(before.needs!.energy, 0);
    await restored.shutdown();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
