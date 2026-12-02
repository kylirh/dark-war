import { decodeFlightFrame, FlightFrame } from "../src/net/flight-snapshot";
import type { FlightMode } from "../src/net/flight-input";
/** Durable resume identity preserves pilot purchases and ground location. */
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import {
  BADDLAR_TERMINAL,
  SHIPYARD_POSITION,
} from "../src/engine/core/spaceport-world";
import { buyHull, startPilot } from "../src/engine/flight/pilot-progress";
import { ItemType, SerializedState } from "../src/engine/types";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import { RoomSession } from "./multiplayer-server";
import { saveRoomCheckpoint } from "./room-checkpoint";

it("resumes the same paid hull after closing and reopening a room", async () => {
  const directory = mkdtempSync(join(tmpdir(), "dark-war-pilot-"));
  const credential = "a".repeat(64);
  const game = new Game({ mode: "online", worldSeed: 122 });
  game.resetToWorld(BADDLAR_TERMINAL);
  const state = game.getState();
  startPilot(state.player);
  setPositionFromGrid(
    state.player,
    SHIPYARD_POSITION[0],
    SHIPYARD_POSITION[1] + 1,
  );
  expect(buyHull(state, state.player, "retrowflex")).toContain("ready");
  saveRoomCheckpoint(directory, "port", {
    seed: 122,
    worlds: [game.serialize()],
    pilots: [
      {
        verifier: createHash("sha256").update(credential).digest("hex"),
        address: BADDLAR_TERMINAL,
        player: game.serializePilot(state.player),
      },
    ],
  });
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const room = new RoomSession("port", () => {}, directory);
      let received: SerializedState | undefined;
      const socket = {
        readyState: WebSocket.OPEN,
        send: (raw: string): void => {
          const packet = JSON.parse(raw) as {
            type: string;
            state?: SerializedState;
          };
          if (packet.type === "state_full") received = packet.state;
        },
      } as WebSocket;
      room.addClient(socket, "Pilot", credential);
      room.handleMessage(socket, Buffer.from('{"type":"start_game"}'));
      try {
        expect(received?.player.id).toBe(state.player.id);
        expect(received?.player.pilot?.hulls).toEqual(["retrowflex"]);
        expect(received?.player.itemCounts[ItemType.COIN]).toBeUndefined();
        expect(received?.worldSpaceId).toBe(BADDLAR_TERMINAL.spaceId);
      } finally {
        room.removeClient(socket);
        await room.checkpoint();
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("uses the ordered flight stream for a boarded pilot and applies intents on server ticks", async () => {
  const directory = mkdtempSync(join(tmpdir(), "dark-war-flight-network-"));
  const credential = "b".repeat(64);
  const game = new Game({ mode: "online", worldSeed: 124 });
  game.resetToWorld(BADDLAR_TERMINAL);
  const player = game.getState().player;
  startPilot(player);
  setPositionFromGrid(player, SHIPYARD_POSITION[0], SHIPYARD_POSITION[1] + 1);
  buyHull(game.getState(), player, "retrowflex");
  saveRoomCheckpoint(directory, "pilot", {
    seed: 124,
    worlds: [game.serialize()],
    pilots: [
      {
        verifier: createHash("sha256").update(credential).digest("hex"),
        address: BADDLAR_TERMINAL,
        player: game.serializePilot(player),
      },
    ],
  });
  vi.useFakeTimers();
  const room = new RoomSession("pilot", () => {}, directory);
  let mode: FlightMode | undefined;
  let frame: FlightFrame | undefined;
  const socket = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send: (raw: string | Uint8Array): void => {
      if (typeof raw !== "string") {
        frame = decodeFlightFrame(Uint8Array.from(raw).buffer);
        return;
      }
      const message = JSON.parse(raw) as { type: string };
      if (message.type === "flight_mode") mode = message as FlightMode;
    },
  } as WebSocket;
  const send = (message: object): void =>
    room.handleMessage(socket, Buffer.from(JSON.stringify(message)));
  try {
    room.addClient(socket, "Pilot", credential);
    send({ type: "start_game" });
    send({ type: "flight_board", hull: "retrowflex" });
    vi.advanceTimersByTime(50);
    expect(mode?.actorId).toBe(player.id);
    expect(frame?.baseSeq).toBe(0);
    const ship = frame!.upserts[0];
    const initialX = ship.x;
    const baseline = frame!.seq;
    send({
      type: "flight_input",
      epoch: mode!.epoch,
      samples: [
        { seq: 1, tick: frame!.tick, thrust: -1, turn: 0, brake: false },
      ],
    });
    vi.advanceTimersByTime(50);
    expect(frame?.baseSeq).toBe(baseline);
    expect(frame?.ack).toBe(1);
    expect(frame!.upserts[0].x).toBeLessThan(initialX);
    send({
      type: "flight_input",
      epoch: mode!.epoch - 1,
      samples: [
        { seq: 2, tick: frame!.tick, thrust: 1, turn: 0, brake: false },
      ],
    });
    send({
      type: "flight_input",
      epoch: mode!.epoch,
      samples: [
        { seq: 3, tick: frame!.tick - 1, thrust: 1, turn: 0, brake: false },
        { seq: 4, tick: frame!.tick + 99, thrust: 1, turn: 0, brake: false },
      ],
    });
    vi.advanceTimersByTime(50);
    expect(frame?.ack).toBe(1);
    send({
      type: "flight_input",
      epoch: mode!.epoch,
      samples: [
        { seq: 133, tick: frame!.tick, thrust: 0, turn: 0, brake: true },
      ],
    });
    vi.advanceTimersByTime(50);
    expect(frame?.ack).toBe(133);
  } finally {
    room.removeClient(socket);
    await room.checkpoint();
    vi.useRealTimers();
    rmSync(directory, { recursive: true, force: true });
  }
});
