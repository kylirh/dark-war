import { queuePrivateSound } from "../utils/sound-cues";
import { describe, it, expect, beforeEach } from "vitest";
import { Game } from "./game";
import {
  EntityKind,
  ItemType,
  Item,
  MonsterType,
  TileType,
  WeaponType,
  CommandType,
} from "../types";
import { MonsterEntity } from "../entities/monster-entity";
import { setPositionFromGrid } from "../utils/helpers";
import { RNG } from "../utils/rng";
import { enqueueCommand } from "../systems/simulation/commands";
import { stepSimulationTick } from "../systems/simulation/tick";
import { BulletEntity } from "../entities/bullet-entity";
import { SoundEffect } from "../content/sound-effects";
import { TerrainPrototypeTransitionMode } from "../systems/terrain/terrain-prototype";
import { setStateDamageAtIndex, setStateTile } from "../utils/state-tiles";
import { FixtureType, StructureType } from "./world-semantics";
import { MEDKIT_HEAL_AMOUNT } from "../content/item-defs";

describe("Game serialize/deserialize round-trip", () => {
  beforeEach(() => RNG.reseed(424242));

  it("keeps the opening narrative out of the persistent story log", () => {
    const game = new Game({ mode: "offline" });
    game.reset(0);

    expect(game.getState().story).not.toContain(
      "The city is quiet. Megacorp waits to the northeast.",
    );
  });

  it("restores depth, map, player, and entities", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1); // a dungeon level

    const before = game.getState();
    const serialized = game.serialize();
    expect(serialized.plane.width).toBe(before.mapWidth);
    expect(serialized.plane.height).toBe(before.mapHeight);
    expect("map" in serialized).toBe(false);
    expect("wallDamage" in serialized).toBe(false);
    expect("ctdmCharge" in serialized.player).toBe(false);
    expect("ctdmChargeMax" in serialized.player).toBe(false);

    const restored = new Game({ mode: "offline" });
    restored.deserialize(serialized);
    const after = restored.getState();

    expect(after.depth).toBe(before.depth);
    expect(after.worldPlane.layers).toEqual(before.worldPlane.layers);
    expect(after.mapWidth).toBe(before.mapWidth);
    expect(after.mapHeight).toBe(before.mapHeight);
    expect(after.player.gridX).toBe(before.player.gridX);
    expect(after.player.gridY).toBe(before.player.gridY);
    expect(after.entities.length).toBe(before.entities.length);
    const restoredMedkit = after.entities.find(
      (entity) =>
        entity.kind === EntityKind.ITEM && entity.type === ItemType.MEDKIT,
    ) as Item | undefined;
    expect(restoredMedkit?.heal).toBe(MEDKIT_HEAL_AMOUNT);
    expect(after.worldPlane.visuals).toBeDefined();
    expect(after.worldPlane.visuals!.layers.coordinateHash).toEqual(
      before.worldPlane.visuals!.layers.coordinateHash,
    );
  });

  it("uses rare deterministic offline medkits while keeping one online", () => {
    RNG.reseed(9001);
    const firstOffline = new Game({ mode: "offline" });
    firstOffline.reset(1);
    const firstPositions = firstOffline
      .getState()
      .entities.filter(
        (entity) =>
          entity.kind === EntityKind.ITEM && entity.type === ItemType.MEDKIT,
      )
      .map((entity) => [entity.gridX, entity.gridY]);

    RNG.reseed(9001);
    const secondOffline = new Game({ mode: "offline" });
    secondOffline.reset(1);
    const secondPositions = secondOffline
      .getState()
      .entities.filter(
        (entity) =>
          entity.kind === EntityKind.ITEM && entity.type === ItemType.MEDKIT,
      )
      .map((entity) => [entity.gridX, entity.gridY]);

    expect(firstPositions).toEqual(secondPositions);
    expect(firstPositions).toHaveLength(1);

    RNG.reseed(9001);
    const offlineBetweenDrops = new Game({ mode: "offline" });
    offlineBetweenDrops.reset(2);
    expect(
      offlineBetweenDrops
        .getState()
        .entities.filter(
          (entity) =>
            entity.kind === EntityKind.ITEM && entity.type === ItemType.MEDKIT,
        ),
    ).toHaveLength(0);

    RNG.reseed(9001);
    const online = new Game({ mode: "online" });
    online.reset(1);
    expect(
      online
        .getState()
        .entities.filter(
          (entity) =>
            entity.kind === EntityKind.ITEM && entity.type === ItemType.MEDKIT,
        ),
    ).toHaveLength(1);
  });

  it("carries saved simulation state and resets the run-local fields", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);

    // Every value here differs from a fresh state's default (tick 0,
    // REALTIME, 0.85, 0.85), so a field that is silently reset rather than
    // carried cannot satisfy this test by coincidence.
    const state = game.getState();
    state.sim.nowTick = 137;
    state.sim.mode = "PLANNING";
    state.sim.timeScale = 0.25;
    state.sim.targetTimeScale = 0.4;
    // Run-local pacing state, deliberately outside the save format.
    state.sim.accumulatorMs = 31;
    state.sim.pauseReasons.add("menu");

    const serialized = game.serialize();
    expect("accumulatorMs" in serialized.sim).toBe(false);
    expect("lastFrameMs" in serialized.sim).toBe(false);
    expect("pauseReasons" in serialized.sim).toBe(false);

    const restored = new Game({ mode: "offline" });
    restored.deserialize(serialized);
    const after = restored.getState();

    // The four fields a save carries.
    expect(after.sim.nowTick).toBe(137);
    expect(after.sim.mode).toBe("PLANNING");
    expect(after.sim.timeScale).toBe(0.25);
    expect(after.sim.targetTimeScale).toBe(0.4);

    // The three it does not: a load starts them fresh rather than
    // inheriting the saving session's frame pacing or pause reasons.
    expect(after.sim.accumulatorMs).toBe(0);
    expect(after.sim.pauseReasons.size).toBe(0);
  });

  it("carries the remaining save-backed state fields across a load", () => {
    // `deserialize` builds its state by spreading `createBaseState()` and then
    // overriding the fields a save actually carries. That ordering is the only
    // thing keeping these four from reverting to a fresh level's defaults, and
    // it is invisible to every other test: moving the spread below the
    // overrides leaves the whole suite green. Each value below differs from the
    // default the base state supplies, so a silently reset field fails here.
    const game = new Game({ mode: "offline" });
    game.reset(1);

    const state = game.getState();
    state.story.push("the workshop lights came back on");
    state.options.godMode = true;
    state.effects.push({
      id: "fx1",
      type: "spark",
      worldX: 64,
      worldY: 96,
      ageTicks: 2,
      durationTicks: 10,
    });

    // `reset` already seeds a story line, so compare against the whole log as
    // it stood at save time rather than just the appended entry.
    const expectedStory = [...state.story];
    expect(expectedStory.length).toBeGreaterThan(0);

    const restored = new Game({ mode: "offline" });
    restored.deserialize(game.serialize());
    const after = restored.getState();

    expect(after.story).toEqual(expectedStory);
    expect(after.options.godMode).toBe(true);
    expect(after.effects).toEqual([
      {
        id: "fx1",
        type: "spark",
        worldX: 64,
        worldY: 96,
        ageTicks: 2,
        durationTicks: 10,
      },
    ]);
  });

  it("rejects legacy scalar saves without a world plane", () => {
    const game = new Game({ mode: "offline" });
    expect(() =>
      game.deserialize({
        depth: 1,
        map: [TileType.FLOOR],
        mapWidth: 1,
        mapHeight: 1,
      } as unknown as ReturnType<Game["serialize"]>),
    ).toThrow("Invalid save: missing world plane");
  });

  it("rebuilds the tile source over the restored map", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const restored = new Game({ mode: "offline" });
    restored.deserialize(game.serialize());
    const state = restored.getState();
    // tiles must reference the restored authoritative plane.
    expect(state.tiles.width).toBe(state.mapWidth);
    expect(state.tiles.getTile(state.player.gridX, state.player.gridY)).toBe(
      state.worldPlane.getTile(state.player.gridX, state.player.gridY),
    );
  });

  it("serializes independent world-plane arrays so deltas can detect changes", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);

    const before = game.serialize();
    setStateTile(game.getState(), 10, 0, TileType.HOLE);
    setStateDamageAtIndex(game.getState(), 10, 5);
    const after = game.serialize();

    // Distinct arrays (not shared references) so a delta baseline sees the diff.
    expect(after.plane.ground).not.toBe(before.plane.ground);
    expect(after.plane.damage).not.toBe(before.plane.damage);
    expect(before.plane.ground[10]).not.toBe(after.plane.ground[10]);
    expect(before.plane.damage[10]).not.toBe(after.plane.damage[10]);
  });

  it("copies callout transport data without restoring it as world state", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    state.pendingCallouts.push({
      id: "callout-1",
      kind: "speech",
      speakerId: state.player.id,
      text: "Just passing through.",
      worldX: state.player.worldX,
      worldY: state.player.worldY,
      priority: "normal",
      audiencePlayerIds: [state.player.id],
    });

    const serialized = game.serialize();
    state.pendingCallouts[0].audiencePlayerIds?.push("someone-else");
    expect(serialized.callouts[0].audiencePlayerIds).toEqual([state.player.id]);

    const restored = new Game({ mode: "offline" });
    restored.deserialize(serialized);
    expect(restored.getState().pendingCallouts).toEqual([]);
  });

  it("filters alert transport data and does not restore it as world state", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    const state = game.getState();
    state.pendingAlerts.push({
      message: "A private status update.",
      audiencePlayerIds: [state.player.id],
    });

    expect(game.serialize().alerts).toEqual([]);
    expect(
      game
        .serializeForPlayer(state.player.id)
        .alerts.map(({ message }) => message),
    ).toEqual(["You descend into level 1.", "A private status update."]);
    expect(
      game
        .serializeForPlayer("another-player")
        .alerts.map(({ message }) => message),
    ).toEqual(["You descend into level 1."]);

    const restored = new Game({ mode: "online" });
    restored.deserialize(game.serializeForPlayer(state.player.id));
    expect(restored.getState().pendingAlerts).toEqual([]);
  });

  it("reuses each accessibility flood fill until its plane changes", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    game.updateFOV();
    const cachedAccessible = state.accessible;
    game.updateFOV();
    expect(state.accessible).toBe(cachedAccessible);

    state.worldPlane.editCell(0, 0, { damage: 1 });
    game.updateFOV();
    expect(state.accessible).not.toBe(cachedAccessible);
  });

  it("generates a large bounded dungeon in full, with the player on floor", () => {
    RNG.reseed(2024);
    const game = new Game({ mode: "offline" });
    game.reset(1); // a dungeon level
    const state = game.getState();

    expect(state.mapWidth).toBe(128);
    expect(state.mapHeight).toBe(96);
    // The player spawns on floor (up-stairs at the entry).
    expect(state.tiles.passable(state.player.gridX, state.player.gridY)).toBe(
      true,
    );
    expect(state.tiles.getTile(state.player.gridX, state.player.gridY)).toBe(
      TileType.STAIRS_UP,
    );
    // The whole level exists up front, with plenty of floor.
    expect(
      Array.from({ length: state.mapWidth * state.mapHeight }, (_, index) =>
        state.tiles.getTile(
          index % state.mapWidth,
          Math.floor(index / state.mapWidth),
        ),
      ).filter((tile) => tile === TileType.FLOOR).length,
    ).toBeGreaterThan(800);
  });

  it("descends from the outside into a bounded dungeon with down-stairs", () => {
    RNG.reseed(99);
    const game = new Game({ mode: "offline" });
    game.reset(0); // outside city
    game.descend(); // → depth 1 dungeon
    const state = game.getState();

    expect(state.depth).toBe(1);
    expect(state.levelKind).toBe("dungeon");
    expect(state.mapWidth).toBe(128);
    expect(state.worldPlane).toBeDefined();
    expect(state.tiles).toBe(state.worldPlane);
    expect([...state.worldPlane!.layers.structure]).toContain(
      StructureType.WALL,
    );
    expect([...state.worldPlane!.layers.fixture]).toContain(
      FixtureType.STAIRS_DOWN,
    );
    expect(state.tiles.getTile(state.stairsDown[0], state.stairsDown[1])).toBe(
      TileType.STAIRS_DOWN,
    );
  });

  it("restores the authoritative outside WorldPlane after a depth round-trip", () => {
    const game = new Game({ mode: "offline" });
    game.reset(0);
    const outside = game.getState();
    const editX = outside.player.gridX + 1;
    const editY = outside.player.gridY;
    setStateTile(outside, editX, editY, TileType.DOOR_LOCKED);
    const outsidePlane = outside.worldPlane;

    game.descend();
    expect(game.getState().worldPlane).toBeDefined();
    expect(game.getState().tiles).toBe(game.getState().worldPlane);
    game.ascend();

    const restored = game.getState();
    expect(restored.worldPlane).toBe(outsidePlane);
    expect(restored.tiles).toBe(outsidePlane);
    expect(restored.tiles.getTile(editX, editY)).toBe(TileType.DOOR_LOCKED);
    expect(restored.tiles.getTile(editX, editY)).toBe(TileType.DOOR_LOCKED);
  });

  it("spawns pistol bullets at the muzzle, in front of the shooter", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    const player = state.player;
    player.weapon = WeaponType.PISTOL;
    player.ammo = 5;
    player.facingAngle = 0; // aim +x (right)

    enqueueCommand(state, {
      tick: state.sim.nowTick,
      actorId: player.id,
      type: CommandType.FIRE,
      data: { type: "FIRE", dx: 1, dy: 0 },
      priority: 0,
      source: "PLAYER",
    });
    stepSimulationTick(state);

    const bullet = state.entities.find(
      (e): e is BulletEntity => e.kind === EntityKind.BULLET,
    );
    expect(bullet).toBeDefined();
    // Spawned ahead of the player along the aim (muzzle offset), not at center,
    // and outside the player's body so it can never self-collide.
    expect(bullet!.worldX).toBeGreaterThan(player.worldX + 12);
    expect(Math.abs(bullet!.worldY - player.worldY)).toBeLessThan(0.001);
  });

  it("keeps the player present in the entities list", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    const players = state.entities.filter((e) => e.kind === EntityKind.PLAYER);
    expect(players).toHaveLength(1);
    expect(players[0].id).toBe(state.player.id);
  });
});

describe("dungeon item spawning", () => {
  /**
   * The spawn table is a sequence, not a set: each `spawnItems` call draws from
   * the same shrinking `freeTiles` pool, so the *order* of the calls decides
   * which tile every type lands on. Two same-seed runs agree no matter how the
   * calls are arranged, which is why the existing medkit determinism test
   * cannot see a reordering; pinning the ordered type list can, and it does not
   * depend on generated coordinates.
   */
  function itemSpawnSequence(depth: number): ItemType[] {
    RNG.reseed(31337);
    const game = new Game({ mode: "offline" });
    game.reset(depth);
    return game
      .getState()
      .entities.filter((entity) => entity.kind === EntityKind.ITEM)
      .map((entity) => (entity as Item).type);
  }

  function repeat(type: ItemType, count: number): ItemType[] {
    return Array.from({ length: count }, () => type);
  }

  const weaponDrops = [
    ...repeat(ItemType.PISTOL, 2),
    ItemType.LASER_PISTOL,
    ...repeat(ItemType.GYROJET_SMG, 2),
    ...repeat(ItemType.GYROJET_SHOTGUN, 2),
    ...repeat(ItemType.MACRO_METAL_SWORD, 2),
    ItemType.VIBRA_SWORD,
  ];

  it("spawns the depth-1 table in call order", () => {
    expect(itemSpawnSequence(1)).toEqual([
      ...repeat(ItemType.AMMO, 10),
      // Offline depth 1 is a medkit level; depth 2 is not.
      ...repeat(ItemType.MEDKIT, 1),
      ...repeat(ItemType.KEYCARD, 3),
      ...repeat(ItemType.GRENADE, 4),
      ...repeat(ItemType.LAND_MINE, 3),
      ...repeat(ItemType.POWERCELL, 2),
      ...repeat(ItemType.PICKAXE, 1),
      ...weaponDrops,
    ]);
  });

  it("drops the medkit between medkit levels", () => {
    // Weapon counts follow each level's floor area, so compare what precedes them.
    expect(itemSpawnSequence(3).slice(0, 23)).toEqual([
      ...repeat(ItemType.AMMO, 10),
      ...repeat(ItemType.KEYCARD, 3),
      ...repeat(ItemType.GRENADE, 4),
      ...repeat(ItemType.LAND_MINE, 3),
      ...repeat(ItemType.POWERCELL, 2),
      ...repeat(ItemType.PICKAXE, 1),
    ]);
  });

  it("stocks hydroponics floors with garden salvage and more power cells", () => {
    const items = itemSpawnSequence(5);
    const count = (type: ItemType) =>
      items.filter((item) => item === type).length;
    expect(count(ItemType.MEDKIT)).toBe(0);
    // 2 + floor(depth / 4).
    expect(count(ItemType.POWERCELL)).toBe(3);
    for (const type of [
      ItemType.CORN,
      ItemType.POTATO,
      ItemType.CORN_SEED,
      ItemType.POTATO_SEED,
      ItemType.WATERING_CAN,
      ItemType.HOE,
    ])
      expect(count(type)).toBeGreaterThan(0);
  });
});

describe("Game multiplayer player management", () => {
  beforeEach(() => RNG.reseed(7));

  it("adds and removes network players", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    const startCount = game.getState().players.length;

    game.addNetworkPlayer("remote-1");
    expect(game.getState().players.some((p) => p.id === "remote-1")).toBe(true);
    expect(game.getState().players.length).toBe(startCount + 1);

    game.removeNetworkPlayer("remote-1");
    expect(game.getState().players.some((p) => p.id === "remote-1")).toBe(
      false,
    );
    expect(game.getState().entities.some((e) => e.id === "remote-1")).toBe(
      false,
    );
  });

  it("suppresses a shooter's own weapon-sound echo but not for other players", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    game.addNetworkPlayer("p1");
    game.addNetworkPlayer("p2");
    // Both weapon sounds are predicted locally by the firing client.
    game
      .getState()
      .pendingSounds.push(
        { effect: SoundEffect.SHOOT, sourceId: "p1" },
        { effect: SoundEffect.LASER_SHOOT, sourceId: "p1" },
        { effect: SoundEffect.SMG_SHOOT, sourceId: "p1" },
        { effect: SoundEffect.SHOTGUN_BLAST, sourceId: "p1" },
      );

    const effectsFor = (playerId: string): string[] =>
      (game.serializeForPlayer(playerId).sounds ?? []).map(
        (sound) => sound.effect,
      );
    const weaponSounds = [
      SoundEffect.SHOOT,
      SoundEffect.LASER_SHOOT,
      SoundEffect.SMG_SHOOT,
      SoundEffect.SHOTGUN_BLAST,
    ];

    expect(effectsFor("p1")).toEqual([]);
    expect(effectsFor("p2")).toEqual(expect.arrayContaining(weaponSounds));
  });

  it("sends the shooter cues their client did not predict", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    game.addNetworkPlayer("p1");
    game
      .getState()
      .pendingSounds.push(
        { effect: SoundEffect.THROW, sourceId: "p1" },
        { effect: SoundEffect.DRY_FIRE, sourceId: "p1" },
      );

    const effects = (game.serializeForPlayer("p1").sounds ?? []).map(
      (sound) => sound.effect,
    );
    expect(effects).toEqual(
      expect.arrayContaining([SoundEffect.THROW, SoundEffect.DRY_FIRE]),
    );
  });

  it("sends a private cue only to its audience, without naming it", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    game.addNetworkPlayer("p1");
    game.addNetworkPlayer("p2");
    queuePrivateSound(game.getState(), SoundEffect.DENIED, "p1");

    const denied = (playerId: string) =>
      (game.serializeForPlayer(playerId).sounds ?? []).filter(
        (sound) => sound.effect === SoundEffect.DENIED,
      );
    expect(denied("p1")).toEqual([{ effect: SoundEffect.DENIED }]);
    expect(denied("p2")).toEqual([]);
  });

  it("preserves spatial sound metadata for network clients", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    game.addNetworkPlayer("p1");
    game.getState().pendingSounds.push({
      effect: SoundEffect.MUTANT_EAT,
      worldX: 320,
      worldY: 640,
      maxDistancePx: 480,
      minimumVolumeScale: 0.2,
      sourceId: "monster-1",
    });

    expect(game.serializeForPlayer("p1").sounds).toContainEqual({
      effect: SoundEffect.MUTANT_EAT,
      worldX: 320,
      worldY: 640,
      maxDistancePx: 480,
      minimumVolumeScale: 0.2,
    });
  });

  it("does not spawn the CTDM item in online mode", () => {
    const online = new Game({ mode: "online" });
    online.reset(0); // outside level (where the CTDM normally is)
    const hasCtdm = online
      .getState()
      .entities.some((e) => (e as { type?: string }).type === "CTDM");
    expect(hasCtdm).toBe(false);
  });

  it("loads the terrain prototype through the canonical tile source", () => {
    const prototypeGame = new Game();
    prototypeGame.reset(0);
    prototypeGame.loadTerrainPrototype();

    const state = prototypeGame.getState();
    expect(state.terrainPrototype).toBeDefined();
    expect(state.mapWidth).toBe(40);
    expect(state.mapHeight).toBe(30);
    expect(state.tiles).toBe(state.worldPlane);
    expect(state.tiles).toBe(state.terrainPrototype!.world);
    expect(state.tiles.getTile(20, 3)).toBe(TileType.WALL);
    expect(state.tiles.getTile(20, 6)).toBe(TileType.FLOOR);
    expect([state.player.gridX, state.player.gridY]).toEqual([19, 14]);
    expect(state.entities).toEqual([state.player]);
    expect(state.options.fov).toBe(false);
  });

  it("publishes bounded terrain prototype edits to tile consumers", () => {
    const prototypeGame = new Game();
    prototypeGame.reset(0);
    prototypeGame.loadTerrainPrototype();
    prototypeGame.getState().mapDirty = false;

    const result = prototypeGame.editTerrainPrototypeElevation(22, 14, -1);
    const state = prototypeGame.getState();

    expect(result?.dirtyCellIndices).toHaveLength(9);
    expect(state.changedTiles).toEqual(new Set(result?.dirtyCellIndices));
    expect(state.mapDirty).toBe(false);
    expect(state.story).toEqual([]);
  });

  it("toggles the development shoreline comparison without changing semantics", () => {
    const prototypeGame = new Game();
    prototypeGame.reset(0);
    prototypeGame.loadTerrainPrototype();
    const state = prototypeGame.getState();
    const groundBefore = state.terrainPrototype!.ground.slice();

    expect(prototypeGame.toggleTerrainPrototypeTransitionMode()).toBe(
      TerrainPrototypeTransitionMode.DUAL_GRID,
    );
    expect(state.terrainPrototype!.ground).toEqual(groundBefore);
    expect(prototypeGame.toggleTerrainPrototypeTransitionMode()).toBe(
      TerrainPrototypeTransitionMode.BLOB_47,
    );
  });

  it("detaches a player and re-attaches it to another world with stats intact", () => {
    const from = new Game({ mode: "online" });
    from.reset(1);
    const to = new Game({ mode: "online" });
    to.reset(2);

    const player = from.addNetworkPlayer("traveler");
    player.hp = 37;
    player.weapon = WeaponType.PISTOL;

    const detached = from.detachPlayer("traveler");
    expect(detached).toBe(player);
    expect(from.getState().players.some((p) => p.id === "traveler")).toBe(
      false,
    );
    expect(from.getState().entities.some((e) => e.id === "traveler")).toBe(
      false,
    );

    to.attachExistingPlayer(detached!, to.getState().stairsUp ?? [1, 1]);
    const moved = to.getState().players.find((p) => p.id === "traveler");
    expect(moved).toBeDefined();
    expect(moved!.hp).toBe(37); // stats carried over
    expect(moved!.weapon).toBe(WeaponType.PISTOL);
    expect(to.getState().entities.some((e) => e.id === "traveler")).toBe(true);
  });

  it("respawns in the current world, drops ordinary inventory, and preserves exploration", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    const player = state.player;
    const plane = state.worldPlane;
    const exploredIndex = player.gridX + player.gridY * state.mapWidth;
    state.explored.add(exploredIndex);
    state.exploredByPlayer.set(player.id, state.explored);
    state.worldPlane.editCell(2, 2, { damage: 1 });

    player.score = 123;
    player.hpMax = 24;
    player.sight = 11;
    player.laserChargeMax = 125;
    player.panicChargeMax = 75;
    player.hasCTDM = true;
    player.hasMatterManipulator = true;
    player.inventorySlots = [
      { type: ItemType.VIBRA_SWORD },
      { type: ItemType.AMMO },
      { type: ItemType.MEDKIT },
      { type: ItemType.CTDM },
      { type: ItemType.MATTER_MANIPULATOR },
      { type: ItemType.PANIC_BUTTON },
      ...Array.from({ length: 30 }, () => ({ type: null })),
    ];
    player.ammo = 4;
    player.ammoReserve = 6;
    player.keys = 2;
    player.itemCounts[ItemType.MEDKIT] = 2;
    player.itemCounts[ItemType.COIN] = 3;

    const beforeEntityIds = new Set(state.entities.map((entity) => entity.id));
    const deathWorld = [player.worldX, player.worldY];
    player.hp = 0;
    expect(game.updateDeathStatus()).toBe(true);
    const droppedEntityCount = state.entities.length;
    expect(game.updateDeathStatus()).toBe(false);
    expect(state.entities).toHaveLength(droppedEntityCount);

    const drops = state.entities.filter(
      (entity): entity is Item =>
        entity.kind === EntityKind.ITEM && !beforeEntityIds.has(entity.id),
    );
    expect(drops.map((item) => item.type)).toContain(ItemType.VIBRA_SWORD);
    expect(drops.map((item) => item.type)).toContain(ItemType.PANIC_BUTTON);
    expect(drops.filter((item) => item.type === ItemType.AMMO)).toHaveLength(1);
    expect(drops.find((item) => item.type === ItemType.AMMO)?.amount).toBe(10);
    expect(drops.filter((item) => item.type === ItemType.MEDKIT)).toHaveLength(
      2,
    );
    expect(drops.filter((item) => item.type === ItemType.COIN)).toHaveLength(3);
    expect(drops.filter((item) => item.type === ItemType.CTDM)).toHaveLength(0);
    expect(
      drops.filter((item) => item.type === ItemType.MATTER_MANIPULATOR),
    ).toHaveLength(0);
    expect(
      drops.every(
        (item) =>
          item.worldX === deathWorld[0] && item.worldY === deathWorld[1],
      ),
    ).toBe(true);

    expect(game.respawnPlayer()).toBe(true);
    expect(state.worldPlane).toBe(plane);
    expect(state.worldPlane.layers.damage[plane.indexFor(2, 2)]).toBe(1);
    expect(state.explored).toContain(exploredIndex);
    expect([player.gridX, player.gridY]).toEqual(state.playerStart);
    expect(player.hp).toBe(player.hpMax);
    expect(player.score).toBe(123);
    expect(player.hpMax).toBe(24);
    expect(player.sight).toBe(11);
    expect(player.laserChargeMax).toBe(125);
    expect(player.panicChargeMax).toBe(75);
    expect(player.hasCTDM).toBe(true);
    expect(player.hasMatterManipulator).toBe(true);
    expect(player.inventorySlots.map((slot) => slot.type)).toContain(
      ItemType.CTDM,
    );
    expect(player.inventorySlots.map((slot) => slot.type)).toContain(
      ItemType.MATTER_MANIPULATOR,
    );
    expect(player.inventorySlots.map((slot) => slot.type)).not.toContain(
      ItemType.VIBRA_SWORD,
    );

    const restored = new Game({ mode: "offline" });
    restored.deserialize(game.serialize());
    expect(
      restored
        .getState()
        .entities.some(
          (entity) =>
            entity.kind === EntityKind.ITEM &&
            entity.type === ItemType.VIBRA_SWORD &&
            entity.deathDrop === true,
        ),
    ).toBe(true);
  });

  it("does not allow respawning while the player is alive", () => {
    const game = new Game({ mode: "offline" });
    game.reset(0);
    expect(game.respawnPlayer()).toBe(false);
  });

  /**
   * `respawnPlayer` reaches `findSpawnTile`, which walks outwards from
   * `playerStart` for a tile that is both passable and free of actors. Only
   * the passability half was covered: the round-trip test above asserts the
   * player lands on `playerStart`, which holds whether or not the occupancy
   * half works at all. This pins the other half, so that "always report the
   * tile free" stops being an equally valid implementation.
   *
   * Note what this test deliberately does *not* claim. `findSpawnTile` takes
   * an id to exclude and `respawnPlayer` passes the player's own, but that
   * argument cannot change an answer here: `resetForRespawn` runs first and
   * does `Object.assign(this, new PlayerEntity(0, 0))`, so by the time the
   * search runs the player sits at grid `0,0` rather than at its death
   * position, and `0,0` is sealed border that fails the passability check
   * before occupancy is ever consulted. The exclusion is a guard, as it is at
   * the six call sites in `systems/simulation/`.
   */
  it("pushes the respawn off the spawn tile when another actor holds it", () => {
    const game = new Game({ mode: "offline" });
    game.reset(0);
    const state = game.getState();
    const player = state.player;
    const [startX, startY] = state.playerStart;

    const squatter = new MonsterEntity(startX, startY, MonsterType.RAT, 1);
    state.entityManager.spawn(squatter);

    // Die somewhere else, so the only actor on the spawn tile is the monster.
    setPositionFromGrid(player, startX + 3, startY + 3);
    player.hp = 0;

    expect(game.respawnPlayer()).toBe(true);
    expect([player.gridX, player.gridY]).not.toEqual([startX, startY]);
    expect(state.tiles.passable(player.gridX, player.gridY)).toBe(true);
  });
});

/**
 * `state.players` is a parallel index of the PLAYER-kind entities, maintained
 * alongside `state.entities` by every add/remove path. Several hot-path lookups
 * scan it instead of filtering the full entity array, which is only valid while
 * the two stay in lockstep.
 */
describe("state.players stays in sync with state.entities", () => {
  /** Every PLAYER in entities appears in players, by identity, and vice versa. */
  function expectPlayerIndexConsistent(state: ReturnType<Game["getState"]>) {
    const playerEntities = state.entities.filter(
      (entity) => entity.kind === EntityKind.PLAYER,
    );
    expect(new Set(state.players)).toEqual(new Set(playerEntities));
    for (const player of state.players) {
      // Identity, not just id equality: the lookups return these objects and
      // callers mutate them.
      expect(state.entities.includes(player)).toBe(true);
    }
  }

  it("holds for a fresh single-player game", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    expect(state.players).toHaveLength(1);
    expectPlayerIndexConsistent(state);
  });

  it("holds across level transitions", () => {
    const game = new Game({ mode: "offline" });
    for (const depth of [0, 1, 2, 5]) {
      game.reset(depth);
      expectPlayerIndexConsistent(game.getState());
    }
  });

  it("holds as network players join and leave", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);

    game.addNetworkPlayer("p-two");
    game.addNetworkPlayer("p-three");
    expectPlayerIndexConsistent(game.getState());
    expect(game.getState().players.length).toBeGreaterThanOrEqual(3);

    game.removeNetworkPlayer("p-two");
    expectPlayerIndexConsistent(game.getState());
    expect(game.getState().players.some((p) => p.id === "p-two")).toBe(false);
    expect(game.getState().entities.some((e) => e.id === "p-two")).toBe(false);
  });
});

/** Runtime authority belongs to the receiving game, rather than save metadata. */
describe("load authority", () => {
  it.each(["offline", "online"] as const)(
    "keeps the receiving %s mode",
    (mode) => {
      const source = new Game({
        mode: mode === "offline" ? "online" : "offline",
      });
      source.reset(1);
      const restored = new Game({ mode });
      restored.deserialize(source.serialize());
      expect(restored.getState().multiplayer.mode).toBe(mode);
    },
  );

  it("clears a failed ascent intent without removing nearby companions", () => {
    const game = new Game({ mode: "offline" });
    game.reset(2);
    const state = game.getState();
    const bot = new MonsterEntity(
      state.player.gridX + 1,
      state.player.gridY,
      MonsterType.UTILITY_BOT,
      2,
    );
    state.entityManager.spawn(bot);
    state.pendingPortalId = state.portals.find((portal) =>
      portal.id.endsWith("stairs-up"),
    )!.id;
    const ids = state.entities.map((entity) => entity.id);
    game.ascend();
    expect(game.getState()).toBe(state);
    expect(state.entities.map((entity) => entity.id)).toEqual(ids);
    expect(state.pendingPortalId).toBeUndefined();
  });
});
