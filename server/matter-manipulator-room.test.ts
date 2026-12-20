/**
 * Server-authoritative Matter Manipulator parity: world-edit actions travel
 * through the real RoomSession, are replay- and plane-gated, replicate to
 * every client through keyframes/deltas, and survive a room checkpoint.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import { WorldAddress } from "../src/engine/core/world-space";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../src/engine/core/world-semantics";
import {
  EntityKind,
  ItemType,
  SerializedState,
  TileType,
} from "../src/engine/types";
import { addToInventory } from "../src/engine/utils/inventory";
import { setStateTile } from "../src/engine/utils/state-tiles";
import { NetworkAction, networkWorldKey } from "../src/net/protocol";
import { applyStateDelta, StateDelta } from "../src/net/state-delta";
import { RoomSession } from "./multiplayer-server";

class RoomClient {
  state?: SerializedState;
  /** Every private alert this client has been shown, oldest first. */
  readonly alerts: string[] = [];
  readonly socket = {
    readyState: WebSocket.OPEN,
    send: (raw: string): void => {
      const message = JSON.parse(raw) as
        | { type: "state_full"; state: SerializedState }
        | { type: "state_delta"; delta: StateDelta };
      if (message.type === "state_full") this.state = message.state;
      if (message.type === "state_delta" && this.state) {
        this.state = applyStateDelta(this.state, message.delta);
      }
      if (message.type === "state_full" || message.type === "state_delta") {
        for (const alert of this.state?.alerts ?? []) {
          this.alerts.push(alert.message);
        }
      }
    },
  } as WebSocket;
  private seq = 0;

  constructor(
    readonly room: RoomSession,
    name: string,
  ) {
    room.addClient(this.socket, name);
  }

  get id(): string {
    return this.state!.player.id;
  }

  get worldKey(): string {
    return networkWorldKey(this.state!);
  }

  send(message: object): void {
    this.room.handleMessage(this.socket, Buffer.from(JSON.stringify(message)));
  }

  /** Send a world edit with the next seq; returns the seq that was used. */
  act(action: NetworkAction, seq: number | null = ++this.seq): number | null {
    this.send(
      seq === null
        ? { type: "action", action }
        : { type: "action", action, seq },
    );
    return seq;
  }
}

let surface: Game | undefined;

function surfaceState(): ReturnType<Game["getState"]> {
  return surface!.getState();
}

/** Arm a connected player server-side with the manipulator and materials. */
function arm(
  client: RoomClient,
  items: Partial<Record<ItemType, number>> = {},
): void {
  const player = surface!.getPlayerById(client.id)!;
  player.hasMatterManipulator = true;
  for (const [itemType, count] of Object.entries(items) as Array<
    [ItemType, number]
  >) {
    addToInventory(player, itemType);
    player.itemCounts[itemType] = count;
  }
}

function layerAt(
  state: SerializedState,
  layer: "structure" | "fixture" | "elevation",
  x: number,
  y: number,
): number {
  return state.plane[layer][y * state.plane.width + x];
}

function spawn(): [number, number] {
  return surfaceState().playerStart;
}

beforeEach(() => {
  vi.useFakeTimers();
  surface = undefined;
  const reset = Game.prototype.resetToWorld;
  vi.spyOn(Game.prototype, "resetToWorld").mockImplementation(function (
    this: Game,
    address: WorldAddress,
  ): void {
    reset.call(this, address);
    if (address.spaceId !== "outside") return;
    surface = this;
    const state = this.getState();
    state.options.fov = false;
    state.entityManager.destroyWhere(
      (entity) => entity.kind !== EntityKind.PLAYER,
    );
    const [spawnX, spawnY] = state.playerStart;
    for (let y = spawnY - 4; y <= spawnY + 4; y++) {
      for (let x = spawnX - 4; x <= spawnX + 6; x++) {
        state.worldPlane.editCell(x, y, {
          ground: GroundType.GRASS,
          structure: StructureType.NONE,
          fixture: FixtureType.NONE,
          elevation: 0,
        });
      }
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Matter Manipulator over LAN", () => {
  it("routes mine, place, and shape edits to every client on the plane", () => {
    const room = new RoomSession("quarry", () => {});
    const host = new RoomClient(room, "Host");
    host.send({ type: "start_game" });
    const guest = new RoomClient(room, "Guest");
    vi.advanceTimersByTime(50);
    arm(host, { [ItemType.WALL_BLOCK]: 1 });
    const [x, y] = spawn();
    setStateTile(surfaceState(), x + 2, y, TileType.WALL);
    vi.advanceTimersByTime(100);
    const wall = layerAt(guest.state!, "structure", x + 2, y);
    expect(wall).not.toBe(StructureType.NONE);

    // A realtime tick keeps one command per player, so edits go a tick apart
    // the way successive clicks would.
    const worldKey = host.worldKey;
    host.act({ type: "MINE", tileX: x + 2, tileY: y, worldKey });
    vi.advanceTimersByTime(50);
    // The mined block drops in place for anyone to collect.
    expect(
      guest.state!.entities.some(
        (entity) =>
          entity.kind === EntityKind.ITEM &&
          Math.floor(entity.worldX / 32) === x + 2 &&
          Math.floor(entity.worldY / 32) === y,
      ),
    ).toBe(true);
    host.act({
      type: "PLACE_BLOCK",
      tileX: x + 2,
      tileY: y + 2,
      itemType: ItemType.WALL_BLOCK,
      worldKey,
    });
    vi.advanceTimersByTime(50);
    host.act({
      type: "SHAPE_TERRAIN",
      tileX: x - 2,
      tileY: y,
      delta: 1,
      worldKey,
    });
    vi.advanceTimersByTime(200);

    for (const client of [host, guest]) {
      expect(layerAt(client.state!, "structure", x + 2, y)).toBe(
        StructureType.NONE,
      );
      expect(layerAt(client.state!, "structure", x + 2, y + 2)).toBe(wall);
      expect(layerAt(client.state!, "elevation", x - 2, y)).toBe(1);
    }
    expect(host.state!.player.itemCounts[ItemType.WALL_BLOCK] ?? 0).toBe(0);
  });

  it("preserves rapid drag edits, awards one pickup per mined cell and replicates water", () => {
    const room = new RoomSession("river", () => {});
    const host = new RoomClient(room, "Host");
    host.send({ type: "start_game" });
    const guest = new RoomClient(room, "Guest");
    vi.advanceTimersByTime(50);
    arm(host, { [ItemType.WATER]: 1 });
    arm(guest);
    const [x, y] = spawn();
    const worldKey = host.worldKey;
    for (const dx of [3, 4, 5]) {
      setStateTile(surfaceState(), x + dx, y, TileType.WATER_DEEP);
      host.act({ type: "MINE", tileX: x + dx, tileY: y, worldKey });
    }
    guest.act({ type: "MINE", tileX: x + 3, tileY: y, worldKey });
    host.act({
      type: "PLACE_BLOCK",
      tileX: x + 3,
      tileY: y + 1,
      itemType: ItemType.WATER,
      worldKey,
    });
    vi.advanceTimersByTime(350);
    expect(
      surfaceState().entities.filter(
        (e) => e.kind === EntityKind.ITEM && e.type === ItemType.WATER,
      ),
    ).toHaveLength(3);
    for (const client of [host, guest]) {
      expect(
        client.state!.plane.ground[x + 3 + (y + 1) * client.state!.plane.width],
      ).toBe(GroundType.WATER_SHALLOW);
    }
  });

  it("drops replays, missing seqs, wrong-plane edits, and unarmed players", () => {
    const room = new RoomSession("quarry", () => {});
    const host = new RoomClient(room, "Host");
    host.send({ type: "start_game" });
    const guest = new RoomClient(room, "Guest");
    vi.advanceTimersByTime(50);
    arm(host);
    const [x, y] = spawn();
    const worldKey = host.worldKey;
    const raise = (
      tileX: number,
    ): Extract<NetworkAction, { type: "SHAPE_TERRAIN" }> => ({
      type: "SHAPE_TERRAIN",
      tileX,
      tileY: y,
      delta: 1,
      worldKey,
    });

    const seq = host.act(raise(x - 2));
    host.act(raise(x - 3), seq);
    host.act(raise(x - 3), null);
    host.act({ ...raise(x - 3), worldKey: "megacorp/floor-1" });
    host.act({ ...raise(x - 3), worldKey: undefined } as never);
    guest.act(raise(x + 3));
    vi.advanceTimersByTime(200);

    expect(layerAt(guest.state!, "elevation", x - 2, y)).toBe(1);
    expect(layerAt(guest.state!, "elevation", x - 3, y)).toBe(0);
    expect(layerAt(host.state!, "elevation", x + 3, y)).toBe(0);
  });

  it("lets exactly one of two contending builders claim a site, then dismantles it", () => {
    const room = new RoomSession("yard", () => {});
    const host = new RoomClient(room, "Host");
    host.send({ type: "start_game" });
    const guest = new RoomClient(room, "Guest");
    vi.advanceTimersByTime(50);
    arm(host, { [ItemType.TREE_ITEM]: 2 });
    arm(guest, { [ItemType.TREE_ITEM]: 2 });
    const [x, y] = spawn();
    const site = { tileX: x + 3, tileY: y - 1 };
    const build = (worldKey: string): NetworkAction => ({
      type: "BUILD",
      ...site,
      blueprint: "shed",
      rotation: 0,
      worldKey,
    });

    host.act(build(host.worldKey));
    guest.act(build(guest.worldKey));
    vi.advanceTimersByTime(200);

    const buildings = host.state!.plane.buildings ?? [];
    expect(buildings).toHaveLength(1);
    expect(buildings[0]).toMatchObject({
      blueprint: "shed",
      rotation: 0,
      x: site.tileX,
      y: site.tileY,
    });
    expect(guest.state!.plane.buildings).toEqual(buildings);
    const spent = [host, guest].map(
      (client) => client.state!.player.itemCounts[ItemType.TREE_ITEM] ?? 0,
    );
    expect(spent.sort()).toEqual([0, 2]);

    guest.act({
      type: "DISMANTLE",
      ...site,
      buildingId: "not-a-building",
      worldKey: guest.worldKey,
    });
    vi.advanceTimersByTime(100);
    expect(host.state!.plane.buildings).toHaveLength(1);

    guest.act({
      type: "DISMANTLE",
      ...site,
      buildingId: buildings[0].id,
      worldKey: guest.worldKey,
    });
    vi.advanceTimersByTime(200);
    expect(host.state!.plane.buildings ?? []).toEqual([]);
    expect(guest.state!.plane.buildings ?? []).toEqual([]);
  });

  it("restores built structures when the room reopens", async () => {
    const directory = mkdtempSync(join(tmpdir(), "dark-war-build-room-"));
    try {
      const room = new RoomSession("homestead", () => {}, directory);
      const host = new RoomClient(room, "Host");
      host.send({ type: "start_game" });
      arm(host, { [ItemType.TREE_ITEM]: 2 });
      const [x, y] = spawn();
      host.act({
        type: "BUILD",
        tileX: x + 3,
        tileY: y - 1,
        blueprint: "shed",
        rotation: 0,
        worldKey: host.worldKey,
      });
      vi.advanceTimersByTime(200);
      const buildings = host.state!.plane.buildings;
      expect(buildings).toHaveLength(1);
      const structures = host.state!.plane.structure;
      room.removeClient(host.socket);
      await room.checkpoint();

      const restored = new RoomSession("homestead", () => {}, directory);
      const builder = new RoomClient(restored, "Builder");
      builder.send({ type: "start_game" });
      expect(builder.state!.plane.buildings).toEqual(buildings);
      expect(builder.state!.plane.structure).toEqual(structures);
      restored.removeClient(builder.socket);
      await restored.checkpoint();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
