/** Durable resume identity preserves pilot purchases and ground location. */
import { FLIGHT_DOCKS } from "../src/engine/flight/flight-content";
import {
  createFlightShip,
  createFlightSystem,
  stepFlight,
} from "../src/engine/flight/flight-world";
import { decodeFlightFrame, FlightFrame } from "../src/net/flight-snapshot";
import type { FlightMode, FlightObjects } from "../src/net/flight-input";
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
  const clocks: number[] = [];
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
      if (message.type === "flight_objects") {
        const { clockTicks } = message as FlightObjects;
        if (clockTicks !== undefined) clocks.push(clockTicks);
      }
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
    const offline = createFlightSystem(124);
    offline.tick = frame!.tick;
    offline.ships = [structuredClone(ship)];
    const intent = { thrust: -1, turn: 0, brake: false } as const;
    for (let substep = 0; substep < 3; substep++)
      stepFlight(offline, new Map([[ship.id, intent]]));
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
    for (const key of ["x", "y", "vx", "vy", "heading"] as const)
      expect(frame!.upserts[0][key]).toBe(offline.ships[0][key]);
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
    // Flying pilots get no ground state, so the shared clock must reach them here.
    expect(clocks).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    expect(clocks.length).toBeGreaterThan(3);
    expect(clocks.length).toBeLessThan(8);
    expect(clocks.at(-1)! - clocks[0]).toBeGreaterThan(60);
  } finally {
    room.removeClient(socket);
    await room.checkpoint();
    vi.useRealTimers();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("lands two pilots at independent safe cells, skipping a stalled recipient and restoring its baseline", async () => {
  const directory = mkdtempSync(join(tmpdir(), "dark-war-two-pilots-"));
  const dock = FLIGHT_DOCKS.jenivice;
  const game = new Game({ mode: "online", worldSeed: 432 });
  game.resetToWorld(FLIGHT_DOCKS.baddlar.address);
  const savedTicks = 50_000;
  game.getState().clock.ticks = savedTicks;
  const credentials = ["c".repeat(64), "d".repeat(64)];
  const pilots = credentials.map((token, index) => {
    const player = game.addNetworkPlayer(`dock-pilot-${index}`);
    player.pilot = { hulls: ["retrowflex"], salvageClaims: [] };
    const ship = createFlightShip(player.id, "retrowflex", dock.x, dock.y);
    ship.freight = { cultures: index + 1 };
    return {
      ship,
      player: game.serializePilot(player),
      address: FLIGHT_DOCKS.baddlar.address,
      verifier: createHash("sha256").update(token).digest("hex"),
    };
  });
  saveRoomCheckpoint(directory, "docking", {
    seed: 432,
    pilots,
    worlds: [game.serialize()],
    flight: { ...createFlightSystem(432), combat: false },
  });
  vi.useFakeTimers();
  const room = new RoomSession("docking", () => {}, directory);
  function connect(token: string) {
    const received: {
      mode?: FlightMode;
      frame?: FlightFrame;
      state?: SerializedState;
      clockTicks?: number;
    } = {};
    const transport = {
      readyState: WebSocket.OPEN,
      bufferedAmount: 0,
      send(raw: string | Uint8Array): void {
        if (typeof raw !== "string") {
          received.frame = decodeFlightFrame(Uint8Array.from(raw).buffer);
          return;
        }
        const data = JSON.parse(raw);
        if (data.type === "flight_mode") received.mode = data;
        if (data.type === "flight_objects")
          received.clockTicks ??= data.clockTicks;
        if (data.type === "state_full") received.state = data.state;
      },
    };
    const socket = transport as WebSocket;
    room.addClient(socket, "Pilot", token);
    return {
      transport,
      received,
      socket,
      send: (message: object): void =>
        room.handleMessage(socket, Buffer.from(JSON.stringify(message))),
    };
  }
  const a = connect(credentials[0]);
  const b = connect(credentials[1]);
  try {
    a.send({ type: "start_game" });
    vi.advanceTimersByTime(50);
    // A pilot who joins mid-flight gets the time without any ground state.
    expect(b.received.state).toBeUndefined();
    expect(b.received.clockTicks).toBe(savedTicks);
    const baseline = b.received.frame!.seq;
    b.transport.bufferedAmount = 300 * 1024;
    vi.advanceTimersByTime(100);
    expect(b.received.frame!.seq).toBe(baseline);
    expect(a.received.frame!.seq).toBeGreaterThan(baseline);
    b.transport.bufferedAmount = 0;
    vi.advanceTimersByTime(50);
    expect(b.received.frame!.baseSeq).toBe(baseline);
    b.send({
      type: "flight_land",
      epoch: b.received.mode!.epoch,
      dock: "xennon",
    });
    vi.advanceTimersByTime(50);
    expect(b.received.state).toBeUndefined();
    for (const endpoint of [a, b])
      endpoint.send({
        type: "flight_land",
        epoch: endpoint.received.mode!.epoch,
        dock: "jenivice",
      });
    vi.advanceTimersByTime(50);
    expect(a.received.state?.worldSpaceId).toBe("jenivice");
    expect(b.received.state?.worldSpaceId).toBe("jenivice");
    expect(a.received.state?.player.pilot?.cargo).toEqual({ cultures: 1 });
    expect(b.received.state?.player.pilot?.cargo).toEqual({ cultures: 2 });
    expect([
      a.received.state?.player.worldX,
      a.received.state?.player.worldY,
    ]).not.toEqual([
      b.received.state?.player.worldX,
      b.received.state?.player.worldY,
    ]);
  } finally {
    room.removeClient(a.socket);
    room.removeClient(b.socket);
    await room.shutdown();
    vi.useRealTimers();
    rmSync(directory, { recursive: true, force: true });
  }
});
