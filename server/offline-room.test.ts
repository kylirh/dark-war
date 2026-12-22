/** Exercise desktop world promotion through the same room and checkpoint path as LAN. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import { SerializedState } from "../src/engine/types";
import { createFlightSystem } from "../src/engine/flight/flight-world";
import { RoomSession } from "./multiplayer-server";
import { importOfflineRoom } from "./offline-room";
import { loadRoomCheckpoint } from "./room-checkpoint";

const credential = "a".repeat(64);
function pilot(
  room: RoomSession,
  key: string,
): {
  close: ReturnType<typeof vi.fn>;
  start: () => void;
  read: () => SerializedState | undefined;
} {
  let state: SerializedState | undefined;
  const close = vi.fn();
  const socket = {
    readyState: WebSocket.OPEN,
    close,
    send: (data: string): void => {
      const message = JSON.parse(data);
      if (message.type === "state_full") state = message.state;
    },
  } as unknown as WebSocket;
  room.addClient(socket, "Test", key);
  return {
    close,
    start: (): void =>
      room.handleMessage(socket, Buffer.from('{"type":"start_game"}')),
    read: (): SerializedState | undefined => state,
  };
}
it("reserves the original pilot, keeps sleeping planes, and resumes a shared save", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dw-import-"));
  const game = new Game({ mode: "offline", worldSeed: 42 });
  game.reset(0);
  const surface = game.serialize();
  game.descend();
  const state = game.serialize();
  expect(state.depth).toBe(1);
  state.player.hp = 13;
  state.player.worldX += 3.5;
  state.players = [state.player];
  state.offlineFlight = { world: createFlightSystem(42) };
  state.sim.timeScale = 0.12;
  state.sim.mode = "PLANNING";
  vi.useFakeTimers();
  try {
    const room = new RoomSession("default", () => {}, dir, undefined, {
      state,
      credential,
    });
    expect(pilot(room, "b".repeat(64)).close).toHaveBeenCalledWith(
      1008,
      expect.any(String),
    );
    const host = pilot(room, credential);
    host.start();
    vi.advanceTimersByTime(100);
    expect(host.read()?.player.worldX).toBe(state.player.worldX);
    await room.checkpoint();
    expect(loadRoomCheckpoint(dir, "default")).toBeUndefined();
    expect(await room.confirmImport()).toBe(true);
    const guest = pilot(room, "b".repeat(64));
    vi.advanceTimersByTime(100);
    expect(host.read()).toMatchObject({
      simulationSeed: state.simulationSeed,
      depth: 1,
      levels: [],
      player: {
        id: state.player.id,
        hp: 13,
        inventorySlots: state.player.inventorySlots,
      },
      sim: { mode: "REALTIME" },
    });
    expect(guest.read()?.depth).toBe(0);
    expect(guest.read()?.player.id).not.toBe(state.player.id);
    expect(guest.read()?.plane.ground).toEqual(surface.plane.ground);
    await room.shutdown();
    const saved = loadRoomCheckpoint(dir, "default")!;
    expect(saved.worlds).toHaveLength(2);
    expect(saved.flight).toBeDefined();
    expect(
      () =>
        new RoomSession("default", () => {}, dir, undefined, {
          state,
          credential,
        }),
    ).toThrow(/already exists/);
    const resumed = new RoomSession("default", () => {}, dir);
    const again = pilot(resumed, credential);
    again.start();
    expect(again.read()?.player.id).toBe(state.player.id);
    expect(again.read()?.depth).toBe(1);
    await resumed.shutdown();
  } finally {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  }
});
it("prefers the active plane on a revisit and rejects unsuitable imports", () => {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  game.descend();
  game.ascend();
  const state = game.serialize();
  expect(state.levels.some((level) => level.depth === state.depth)).toBe(true);
  const result = importOfflineRoom({ state, credential });
  expect(result.worlds).toHaveLength(2);
  expect(result.worlds[0].plane).toBe(state.plane);
  expect(() => importOfflineRoom({ state, credential: "" })).toThrow();
  state.offlineFlight = {
    world: createFlightSystem(42),
    actorId: state.player.id,
  };
  expect(() => importOfflineRoom({ state, credential })).toThrow();
});
