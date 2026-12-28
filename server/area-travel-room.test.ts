/** Themed areas are reachable, shared and saved in an authoritative room. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import {
  LOWER_MINE_ADDRESS,
  UPPER_MINE_ADDRESS,
  WASTELAND_ADDRESS,
  XENNON_SURFACE_ADDRESS,
} from "../src/engine/core/area-regions";
import { Game } from "../src/engine/core/game";
import { serializeWorldPlane } from "../src/engine/core/world-semantics";
import { WorldAddress, worldAddressKey } from "../src/engine/core/world-space";
import {
  EntityKind,
  FLOOR_MAX_DAMAGE,
  SerializedState,
  TileType,
} from "../src/engine/types";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import { setStateTile } from "../src/engine/utils/state-tiles";
import { applyWallDamageAt } from "../src/engine/utils/walls";
import { applyStateDelta, StateDelta } from "../src/net/state-delta";
import { RoomSession } from "./multiplayer-server";

const SURFACE_KEY = "outside/surface";
const worlds = new Map<string, Game>();
let directory: string;

class Client {
  public state?: SerializedState;
  private seq = 0;
  public readonly socket = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    close: (): void => {},
    send: (raw: string): void => {
      const packet = JSON.parse(raw) as {
        type: string;
        state?: SerializedState;
        delta?: StateDelta;
      };
      if (packet.type === "state_full") this.state = packet.state;
      if (packet.type === "state_delta" && this.state && packet.delta)
        this.state = applyStateDelta(this.state, packet.delta);
    },
  } as unknown as WebSocket;

  constructor(
    private readonly room: RoomSession,
    name: string,
    credential: string,
  ) {
    room.addClient(this.socket, name, credential.repeat(64));
  }

  get plane(): string {
    return `${this.state!.worldSpaceId}/${this.state!.worldPlaneId}`;
  }

  send(message: object): void {
    this.room.handleMessage(this.socket, Buffer.from(JSON.stringify(message)));
  }

  placeAt(x: number, y: number): void {
    const world = worlds.get(this.plane)!;
    setPositionFromGrid(world.getPlayerById(this.state!.player.id)!, x, y);
  }

  travel(type: "DESCEND" | "ASCEND"): void {
    this.send({ type: "action", seq: ++this.seq, action: { type } });
    vi.advanceTimersByTime(300);
  }

  takePortal(id: string, type: "DESCEND" | "ASCEND"): void {
    const portal = worlds
      .get(this.plane)!
      .getState()
      .portals.find((candidate) => candidate.id === id)!;
    this.placeAt(portal.source.x, portal.source.y);
    this.travel(type);
  }
}

/** Skip the flight: open a hole at home that lands at `destination`. */
function dropInto(client: Client, destination: WorldAddress): void {
  const state = worlds.get(SURFACE_KEY)!.getState();
  const [x, y] = [20, 20];
  state.portals = [
    ...state.portals.filter(({ id }) => id !== "test-hole"),
    {
      id: "test-hole",
      kind: "hole",
      source: { spaceId: "outside", planeId: "surface", x, y },
      destination: { ...destination, entry: "start" },
    },
  ];
  setStateTile(state, x, y, TileType.HOLE);
  client.placeAt(x, y);
  vi.advanceTimersByTime(300);
}

beforeEach(() => {
  vi.useFakeTimers();
  worlds.clear();
  directory = mkdtempSync(join(tmpdir(), "dark-war-areas-"));
  const reset = Game.prototype.resetToWorld;
  vi.spyOn(Game.prototype, "resetToWorld").mockImplementation(function (
    this: Game,
    address: WorldAddress,
  ): void {
    reset.call(this, address);
    // Creatures would add chance damage to a test about travel.
    this.getState().entityManager.destroyWhere(
      ({ kind }) => kind === EntityKind.MONSTER,
    );
    worlds.set(worldAddressKey(address), this);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});

function openRoom(): { room: RoomSession; host: Client; guest: Client } {
  const room = new RoomSession("areas", () => {}, directory);
  const host = new Client(room, "Ada", "a");
  host.send({ type: "start_game" });
  const guest = new Client(room, "Bo", "b");
  vi.advanceTimersByTime(200);
  return { room, host, guest };
}

it("walks one player from the moon through both mine levels and back", () => {
  const { host, guest } = openRoom();
  dropInto(host, XENNON_SURFACE_ADDRESS);
  expect(host.plane).toBe("xennon/surface");

  host.takePortal("xennon/surface:mine", "DESCEND");
  expect(host.plane).toBe("xennon-mine/upper-gallery");
  expect(host.state!.wallSet).toBe("regolith");
  host.takePortal("xennon-mine/upper-gallery:stairs-down", "DESCEND");
  expect(host.plane).toBe("xennon-mine/lower-gallery");
  expect(guest.plane).toBe(SURFACE_KEY);

  host.takePortal("xennon-mine/lower-gallery:stairs-up", "ASCEND");
  expect(host.plane).toBe("xennon-mine/upper-gallery");
  host.takePortal("xennon-mine/upper-gallery:stairs-up", "ASCEND");
  expect(host.plane).toBe("xennon/surface");
});

it("falls to the exact cell below and stops at bedrock", () => {
  const { host } = openRoom();
  dropInto(host, UPPER_MINE_ADDRESS);
  const upper = worlds.get("xennon-mine/upper-gallery")!.getState();
  const [x, y] = [upper.stairsDown[0] - 1, upper.stairsDown[1]];
  setStateTile(upper, x, y, TileType.HOLE);
  host.placeAt(x, y);
  vi.advanceTimersByTime(300);
  expect(host.plane).toBe(worldAddressKey(LOWER_MINE_ADDRESS));
  expect(Math.floor(host.state!.player.worldX / 32)).toBe(x);
  expect(Math.floor(host.state!.player.worldY / 32)).toBe(y);

  const lower = worlds.get("xennon-mine/lower-gallery")!.getState();
  applyWallDamageAt(lower, x, y, FLOOR_MAX_DAMAGE);
  expect(lower.tiles.getTile(x, y)).not.toBe(TileType.HOLE);
  // Even a hole forced into bedrock has nowhere to send a player.
  setStateTile(lower, x, y, TileType.HOLE);
  vi.advanceTimersByTime(300);
  expect(host.plane).toBe("xennon-mine/lower-gallery");
});

it("returns a pilot to a changed wasteland after reconnect and restart", async () => {
  const { room, host, guest } = openRoom();
  dropInto(host, WASTELAND_ADDRESS);
  dropInto(guest, WASTELAND_ADDRESS);
  const key = worldAddressKey(WASTELAND_ADDRESS);
  const flats = worlds.get(key)!.getState();
  const [x, y] = [flats.stairsDown[0] + 1, flats.stairsDown[1]];
  // A returning pilot is given a free cell, so leave the host's own cell free.
  guest.placeAt(x - 1, y);
  const [startX, startY] = [
    host.state!.player.worldX,
    host.state!.player.worldY,
  ];
  setStateTile(flats, x, y, TileType.WALL);
  vi.advanceTimersByTime(200);
  const changed = serializeWorldPlane(flats.worldPlane).structure;
  expect(guest.state!.plane.structure).toEqual(changed);

  room.removeClient(host.socket);
  vi.advanceTimersByTime(200);
  const returned = new Client(room, "Ada", "a");
  vi.advanceTimersByTime(200);
  expect(returned.plane).toBe(key);
  expect(returned.state!.player.worldX).toBeCloseTo(startX, 0);
  expect(returned.state!.player.worldY).toBeCloseTo(startY, 0);
  expect(returned.state!.plane.structure).toEqual(changed);

  room.removeClient(returned.socket);
  room.removeClient(guest.socket);
  await room.checkpoint();
  const reopened = new RoomSession("areas", () => {}, directory);
  const resumed = new Client(reopened, "Ada", "a");
  resumed.send({ type: "start_game" });
  vi.advanceTimersByTime(200);
  expect(resumed.plane).toBe(key);
  expect(resumed.state!.plane.structure).toEqual(changed);
  reopened.removeClient(resumed.socket);
  await reopened.checkpoint();
});
