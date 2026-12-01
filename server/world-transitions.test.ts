/** Exercise real authoritative migration and wire snapshots with deterministic worlds. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RawData, WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import { WorldAddress, worldAddressKey } from "../src/engine/core/world-space";
import {
  EntityKind,
  HOLE_FALL_DAMAGE,
  ItemType,
  SerializedState,
  TileType,
} from "../src/engine/types";
import { RNG } from "../src/engine/utils/rng";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import { setStateTile } from "../src/engine/utils/state-tiles";
import { addToInventory } from "../src/engine/utils/inventory";
import { startMultiplayerServer } from "./multiplayer-server";

type Server = Awaited<ReturnType<typeof startMultiplayerServer>>;
let server: Server | undefined;
const worlds = new Map<string, Game>();
let configureWorld: (game: Game, address: WorldAddress) => void;

beforeEach(() => {
  RNG.reseed(17);
  worlds.clear();
  configureWorld = (): void => {};
  const reset = Game.prototype.resetToWorld;
  vi.spyOn(Game.prototype, "resetToWorld").mockImplementation(function (
    this: Game,
    address: WorldAddress,
  ): void {
    reset.call(this, address);
    this.getState().entityManager.destroyWhere(
      (entity) => entity.kind !== EntityKind.PLAYER,
    );
    configureWorld(this, address);
    worlds.set(worldAddressKey(address), this);
  });
});
afterEach(async () => {
  await server?.close();
  server = undefined;
  vi.restoreAllMocks();
});

function receive(
  socket: WebSocket,
  type: string,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timeout waiting for ${type}`));
    }, 3000);
    const onMessage = (raw: RawData): void => {
      const message = JSON.parse(raw.toString()) as Record<string, unknown>;
      if (message.type === type) {
        cleanup();
        resolve(message);
      }
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      socket.off("message", onMessage);
    };
    socket.on("message", onMessage);
  });
}
function send(socket: WebSocket, message: unknown): void {
  socket.send(JSON.stringify(message));
}
async function snapshot(socket: WebSocket): Promise<SerializedState> {
  const response = receive(socket, "state_full");
  send(socket, { type: "request_keyframe" });
  return (await response).state as SerializedState;
}
async function join(name: string): Promise<WebSocket> {
  const socket = new WebSocket(
    `ws://localhost:${server!.port}/?room=transitions&name=${name}`,
  );
  await receive(socket, "welcome");
  return socket;
}
async function start(): Promise<WebSocket> {
  server = await startMultiplayerServer(0);
  const socket = await join("Host");
  const response = receive(socket, "state_full");
  send(socket, { type: "start_game" });
  await response;
  return socket;
}
async function inWorld(
  socket: WebSocket,
  key: string,
): Promise<SerializedState> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const state = await snapshot(socket);
    if (`${state.worldSpaceId}/${state.worldPlaneId}` === key) return state;
  }
  throw new Error(`did not reach ${key}`);
}
async function travel(
  socket: WebSocket,
  game: Game,
  portalId: string,
  type: "DESCEND" | "ASCEND",
): Promise<SerializedState> {
  const current = await snapshot(socket);
  const player = game.getPlayerById(current.player.id)!;
  const portal = game
    .getState()
    .portals.find((candidate) => candidate.id === portalId)!;
  setPositionFromGrid(player, portal.source.x, portal.source.y);
  send(socket, { type: "action", action: { type } });
  return inWorld(socket, worldAddressKey(portal.destination));
}
function position(state: SerializedState): [number, number] {
  return [
    Math.floor(state.player.worldX / 32),
    Math.floor(state.player.worldY / 32),
  ];
}

describe("authoritative world transitions", () => {
  it("falls vertically beside downstairs and moves only the falling player", async () => {
    const host = await start();
    const guest = await join("Guest");
    const surface = worlds.get("outside/surface")!;
    await travel(host, surface, "outside/surface:stairs-down", "DESCEND");
    const floor = worlds.get("megacorp/floor-1")!;
    const current = await snapshot(host);
    const player = floor.getPlayerById(current.player.id)!;
    player.hp = 50;
    player.itemCounts[ItemType.COIN] = 7;
    floor.getState().exploredByPlayer.get(player.id)!.add(42);
    floor
      .getState()
      .playerSocialFacts.set(
        player.id,
        new Map([["remembered-speaker", { flags: { met: true } }]]),
      );
    const [x, y] = floor.getState().stairsDown;
    setStateTile(floor.getState(), x - 1, y, TileType.HOLE);
    setPositionFromGrid(player, x - 1, y);
    const landed = await inWorld(host, "megacorp/floor-2");
    expect(position(landed)).toEqual([x - 1, y]);
    expect(landed.player.id).toBe(player.id);
    expect(landed.player.hp).toBe(50 - HOLE_FALL_DAMAGE);
    expect(landed.player.itemCounts[ItemType.COIN]).toBe(7);
    expect((await snapshot(guest)).worldSpaceId).toBe("outside");
    expect(floor.getPlayerById(player.id)).toBeUndefined();
    await travel(
      host,
      worlds.get("megacorp/floor-2")!,
      "megacorp/floor-2:stairs-up",
      "ASCEND",
    );
    expect(floor.getState().tiles.getTile(x - 1, y)).toBe(TileType.HOLE);
    const returned = await snapshot(host);
    expect(returned.explored).toContain(42);
    expect(returned.socialFacts?.["remembered-speaker"].flags?.met).toBe(true);
  });

  it("uses the same deterministic fallback when destination upstairs is blocked", async () => {
    configureWorld = (game, address): void => {
      if (worldAddressKey(address) !== "megacorp/floor-1") return;
      const state = game.getState();
      const [x, y] = state.stairsUp!;
      setStateTile(state, x, y, TileType.WALL);
      setStateTile(state, x + 1, y, TileType.FLOOR);
    };
    const host = await start();
    const state = await travel(
      host,
      worlds.get("outside/surface")!,
      "outside/surface:stairs-down",
      "DESCEND",
    );
    expect(position(state)).toEqual([
      state.stairsUp![0] + 1,
      state.stairsUp![1],
    ]);
    expect(
      worlds
        .get("megacorp/floor-1")!
        .getState()
        .tiles.passable(...position(state)),
    ).toBe(true);
  });

  it.each(["park-grotto", "park-workshop"])(
    "round-trips the authored %s portal with exact landing coordinates",
    async (name) => {
      const host = await start();
      const surface = worlds.get("outside/surface")!;
      const portal = surface
        .getState()
        .portals.find(
          (candidate) => candidate.id === `outside/surface:${name}`,
        )!;
      const interior = await travel(host, surface, portal.id, "DESCEND");
      const interiorGame = worlds.get(
        `${interior.worldSpaceId}/${interior.worldPlaneId}`,
      )!;
      const exit = interiorGame
        .getState()
        .portals.find((candidate) => candidate.id.endsWith(":exit"))!;
      const returned = await travel(host, interiorGame, exit.id, "ASCEND");
      expect(position(returned)).toEqual([
        exit.destination.x,
        exit.destination.y,
      ]);
      expect(returned.player.id).toBe(interior.player.id);
    },
  );
});

it("opens the arcade privately without freezing the shared workshop", async () => {
  const host = await start();
  const guest = await join("Guest");
  const surface = worlds.get("outside/surface")!;
  await travel(host, surface, "outside/surface:park-workshop", "DESCEND");
  await travel(guest, surface, "outside/surface:park-workshop", "DESCEND");

  const workshop = worlds.get("settlement/park-workshop")!;
  const state = workshop.getState();
  const cabinet = state.signs.find(
    (sign) => sign.definitionId === "settlement.beacon-relay",
  )!;
  const hostPlayer = workshop.getPlayerById((await snapshot(host)).player.id)!;
  setPositionFromGrid(hostPlayer, cabinet.x, cabinet.y + 1);
  const index = cabinet.x + cabinet.y * state.mapWidth;
  await vi.waitFor(() =>
    expect(state.visibilityByPlayer.get(hostPlayer.id)?.has(index)).toBe(true),
  );
  send(host, {
    type: "action",
    seq: 2,
    action: { type: "INTERACT", dx: 0, dy: -1 },
  });

  await vi.waitFor(async () => {
    const hostView = await snapshot(host);
    expect(hostView.activeSign?.activity).toBe("beacon-relay");
  });
  const guestView = await snapshot(guest);
  expect(guestView.signs).toContainEqual(cabinet);
  expect(guestView.activeSign).toBeUndefined();
  const tick = state.sim.nowTick;
  await vi.waitFor(() => expect(state.sim.nowTick).toBeGreaterThan(tick));

  send(host, { type: "action", seq: 3, action: { type: "SIGN_CLOSE" } });
  await vi.waitFor(async () =>
    expect((await snapshot(host)).activeSign).toBeUndefined(),
  );
  guest.close();
  host.close();
});

it("crafts inventory exactly once on the server after a private bench interaction", async () => {
  const host = await start();
  await travel(
    host,
    worlds.get("outside/surface")!,
    "outside/surface:park-workshop",
    "DESCEND",
  );
  const workshop = worlds.get("settlement/park-workshop")!;
  const state = workshop.getState();
  const player = workshop.getPlayerById((await snapshot(host)).player.id)!;
  const bench = state.signs.find(
    (sign) => sign.definitionId === "settlement.crafting-bench",
  )!;
  setPositionFromGrid(player, bench.x, bench.y + 1);
  addToInventory(player, ItemType.ROCK);
  player.itemCounts[ItemType.ROCK] = 4;
  await vi.waitFor(() =>
    expect(
      state.visibilityByPlayer
        .get(player.id)
        ?.has(bench.x + bench.y * state.mapWidth),
    ).toBe(true),
  );

  send(host, {
    type: "action",
    seq: 2,
    action: { type: "CRAFT", recipeId: "stone-edging" },
  });
  await vi.waitFor(async () => {
    const response = receive(host, "state_full");
    send(host, { type: "request_keyframe" });
    const { ackSeq, state: serialized } = await response;
    expect(ackSeq).toBe(2);
    expect(
      (serialized as SerializedState).player.itemCounts[ItemType.WALL_BLOCK],
    ).toBeUndefined();
  });
  expect(player.itemCounts[ItemType.ROCK]).toBe(4);
  send(host, {
    type: "action",
    seq: 3,
    action: { type: "INTERACT", dx: 0, dy: -1 },
  });
  await vi.waitFor(async () =>
    expect((await snapshot(host)).activeSign?.activity).toBe("crafting"),
  );

  send(host, {
    type: "action",
    seq: 4,
    action: { type: "CRAFT", recipeId: "stone-edging" },
  });
  await vi.waitFor(async () =>
    expect((await snapshot(host)).player.itemCounts[ItemType.WALL_BLOCK]).toBe(
      1,
    ),
  );
  send(host, {
    type: "action",
    seq: 4,
    action: { type: "CRAFT", recipeId: "stone-edging" },
  });
  const afterReplay = await snapshot(host);
  expect(afterReplay.player.itemCounts[ItemType.WALL_BLOCK]).toBe(1);
  expect(afterReplay.player.itemCounts[ItemType.ROCK]).toBe(2);
  send(host, {
    type: "action",
    seq: 5,
    action: { type: "CRAFT", recipeId: "stone-edging" },
  });
  await vi.waitFor(async () =>
    expect((await snapshot(host)).player.itemCounts[ItemType.WALL_BLOCK]).toBe(
      2,
    ),
  );
  expect(player.itemCounts[ItemType.ROCK]).toBeUndefined();

  addToInventory(player, ItemType.MACROMETAL_JACKET);
  addToInventory(player, ItemType.MACROMETAL_JACKET);
  send(host, {
    type: "action",
    seq: 6,
    action: { type: "CRAFT", recipeId: "macrometal-jacket-epic" },
  });
  await vi.waitFor(() =>
    expect(player.inventorySlots).toContainEqual({
      type: ItemType.MACROMETAL_JACKET,
      rarity: "epic",
    }),
  );
  expect(
    player.inventorySlots.filter(
      (slot) => slot.type === ItemType.MACROMETAL_JACKET,
    ),
  ).toHaveLength(1);
  const index = player.inventorySlots.findIndex(
    (slot) => slot.type === ItemType.MACROMETAL_JACKET,
  );
  send(host, {
    type: "action",
    seq: 7,
    action: { type: "EQUIPMENT", slot: "armor", inventoryIndex: index },
  });
  await vi.waitFor(async () =>
    expect((await snapshot(host)).player.equipment?.armor?.rarity).toBe("epic"),
  );
  expect(player.inventorySlots[index].type).toBeNull();
  host.close();
});

it("honors an authored hole destination in the authoritative host", async () => {
  const host = await start();
  const source = worlds.get("outside/surface")!;
  const current = await snapshot(host);
  const player = source.getPlayerById(current.player.id)!;
  const [x, y] = [10, 10];
  source.getState().portals.push({
    id: "grotto-hole",
    kind: "hole",
    source: { spaceId: "outside", planeId: "surface", x, y },
    destination: { spaceId: "caves", planeId: "park-grotto", entry: "start" },
  });
  setStateTile(source.getState(), x, y, TileType.HOLE);
  setPositionFromGrid(player, x, y);
  const landed = await inWorld(host, "caves/park-grotto");
  expect(position(landed)).toEqual([x, y]);
  expect(landed.player.hp).toBe(current.player.hp - HOLE_FALL_DAMAGE);
});

it("does not detach a player when no destination landing is available", async () => {
  configureWorld = (game, address): void => {
    if (worldAddressKey(address) !== "megacorp/floor-1") return;
    const state = game.getState();
    for (let y = 0; y < state.mapHeight; y++)
      for (let x = 0; x < state.mapWidth; x++)
        setStateTile(state, x, y, TileType.WALL);
  };
  const host = await start();
  const source = worlds.get("outside/surface")!;
  const current = await snapshot(host);
  const player = source.getPlayerById(current.player.id)!;
  setPositionFromGrid(player, ...source.getState().stairsDown);
  send(host, { type: "action", action: { type: "DESCEND" } });
  const unchanged = await snapshot(host);
  expect(unchanged.worldSpaceId).toBe("outside");
  expect(source.getPlayerById(player.id)).toBe(player);
  expect(worlds.get("megacorp/floor-1")!.getState().players).toHaveLength(0);
});

it("continues a vertical shaft without damage until the compounded final impact", async () => {
  const point: [number, number] = [50, 50];
  configureWorld = (game, address): void => {
    if (address.planeId === "floor-2")
      setStateTile(game.getState(), ...point, TileType.HOLE);
    if (address.planeId === "floor-3")
      setStateTile(game.getState(), ...point, TileType.FLOOR);
  };
  const host = await start();
  await travel(
    host,
    worlds.get("outside/surface")!,
    "outside/surface:stairs-down",
    "DESCEND",
  );
  const game = worlds.get("megacorp/floor-1")!;
  const initial = await snapshot(host);
  const player = game.getPlayerById(initial.player.id)!;
  player.hp = 100;
  const trace: SerializedState[] = [];
  host.on("message", (raw: RawData): void => {
    const message = JSON.parse(raw.toString()) as {
      type: string;
      state?: SerializedState;
    };
    if (message.type === "state_full" && message.state)
      trace.push(message.state);
  });
  setStateTile(game.getState(), ...point, TileType.HOLE);
  setPositionFromGrid(player, ...point);
  const landed = await inWorld(host, "megacorp/floor-3");
  const shaft = trace.find((state) => state.worldPlaneId === "floor-2")!;
  expect(shaft).toBeDefined();
  expect(position(shaft)).toEqual(point);
  expect(shaft.player.hp).toBe(100);
  expect(shaft.player.fallDistance).toBe(1);
  expect(position(landed)).toEqual(point);
  expect(landed.player.hp).toBe(100 - 4 * HOLE_FALL_DAMAGE);
  expect(landed.player.fallDistance).toBeUndefined();
  expect(landed.stairsUp).toEqual(
    worlds.get("megacorp/floor-2")!.getState().stairsDown,
  );
});

it("places lethal impact and death drops on the lower floor", async () => {
  const host = await start();
  const game = worlds.get("outside/surface")!;
  const initial = await snapshot(host);
  const player = game.getPlayerById(initial.player.id)!;
  player.hp = HOLE_FALL_DAMAGE;
  const point: [number, number] = [20, 40];
  setStateTile(game.getState(), ...point, TileType.HOLE);
  setPositionFromGrid(player, ...point);
  const landed = await inWorld(host, "megacorp/floor-1");
  expect(position(landed)).toEqual(point);
  expect(landed.player.hp).toBe(0);
  for (let i = 0; i < 10 && !player.inventoryDroppedOnDeath; i++)
    await snapshot(host);
  expect(player.inventoryDroppedOnDeath).toBe(true);
  expect(game.getPlayerById(player.id)).toBeUndefined();
});
