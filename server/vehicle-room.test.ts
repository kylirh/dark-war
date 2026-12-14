/** Playtest the real room authority, including disconnect and a cold restart. */
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { WebSocket } from "ws";
import { expect, it } from "vitest";
import { Game } from "../src/engine/core/game";
import { worldAddressForDepth } from "../src/engine/core/world-space";
import { taurus } from "../src/engine/entities/vehicle-entity";
import { isNetworkAction } from "../src/net/protocol";
import { overlapsCar } from "../src/engine/systems/vehicle-motion";
import { RoomSession } from "./multiplayer-server";
import { saveRoomCheckpoint } from "./room-checkpoint";

it("shares one car, rejects stale inputs and restores a stopped car and riders on foot", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dark-war-taurus-"));
  const g = new Game({ mode: "online", worldSeed: 122 });
  g.reset(0);
  const keys = Array.from({ length: 5 }, (_, i) => String(i).repeat(64));
  const spots = [
    [40, 63],
    [42, 63],
    [40, 62],
    [42, 62],
    [40, 64],
  ];
  const pilots = keys.map((k, i) => {
    const player = g.serializePilot(g.getState().player);
    player.id = "rider" + i;
    player.repairKit = true;
    const [x, y] = spots[i];
    player.worldX = 32 * x + 16;
    player.worldY = 32 * y + 16;
    return {
      player,
      address: worldAddressForDepth(0),
      verifier: createHash("sha256").update(k).digest("hex"),
    };
  });
  saveRoomCheckpoint(dir, "car", {
    seed: 122,
    worlds: [g.serialize()],
    pilots,
  });
  const sockets = keys.map(
    () =>
      ({ readyState: WebSocket.OPEN, send: () => {} }) as unknown as WebSocket,
  );
  const open = (): RoomSession => {
    const room = new RoomSession("car", () => {}, dir);
    sockets.forEach((ws, i) => room.addClient(ws, "Tester" + i, keys[i]));
    room.handleMessage(sockets[0], Buffer.from('{"type":"start_game"}'));
    return room;
  };
  let room = open();
  try {
    const surface = () => room["worldOfPlayer"]("rider1")!.game.getState();
    const state = surface(),
      car = taurus(state)!;
    const send = (i: number, seq: number, action: object): void =>
      room.handleMessage(
        sockets[i],
        Buffer.from(JSON.stringify({ type: "action", seq, action })),
      );
    const repair = {
      type: "CAR",
      operation: "repair",
      generation: car.generation,
    };
    send(0, 1, repair);
    send(1, 1, repair);
    expect(state.players.map((p) => p.repairKit)).toEqual([
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(car.condition).toBe(100);
    expect(car.seats).toEqual([]);
    const board = { ...repair, operation: "board" };
    for (let i = 0; i < 5; i++) send(i, 2, board);
    expect(car.seats).toEqual(["rider0", "rider1", "rider2", "rider3"]);
    const drive = {
      type: "DRIVE",
      generation: car.generation,
      throttle: 1,
      steer: 0,
      brake: false,
    };
    expect(isNetworkAction({ ...drive, steer: 2 })).toBe(false);
    send(1, 3, drive);
    expect(car.controls.throttle).toBe(0);
    send(0, 3, drive);
    send(0, 3, { ...drive, brake: true });
    room["step"]();
    expect(car.velocityY).toBeLessThan(0);
    car.velocityY = -120;
    room.removeClient(sockets[0]);
    expect(car.handingOver).toBe(true);
    send(4, 4, { ...board, generation: car.generation });
    expect(car.seats.length).toBe(3);
    send(1, 4, { ...drive, generation: car.generation });
    expect(car.controls.brake).toBe(true);
    for (let i = 0; i < 4; i++) room["step"]();
    expect(car.velocityY).toBe(0);
    expect(car.handingOver).toBe(false);
    expect(car.seats[0]).toBe("rider1");
    send(1, 5, drive);
    expect(car.controls.throttle).toBe(0);
    send(1, 6, { ...drive, generation: car.generation });
    room["step"]();
    expect(car.velocityY).toBeLessThan(0);
    for (let i = 0; i < 6; i++) room["step"]();
    expect(car.controls.brake).toBe(true);
    car.condition = 58;
    await room.shutdown();
    room = open();
    const restored = surface(),
      v = taurus(restored)!;
    expect(v.condition).toBe(58);
    expect(v.seats).toEqual([]);
    expect(v.velocityY).toBe(0);
    expect(restored.players.length).toBe(5);
    for (const p of restored.players)
      expect(overlapsCar(v, restored.tiles, p.worldX, p.worldY, 8)).toBe(false);
  } finally {
    await room.shutdown();
    rmSync(dir, { recursive: true, force: true });
  }
});
