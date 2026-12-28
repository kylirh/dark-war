import { describe, it, expect } from "vitest";
import {
  SerializedState,
  EntityKind,
  ItemType,
  Entity,
  MonsterType,
} from "../engine/types";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../engine/core/world-semantics";
import {
  computeStateDelta,
  applyStateDelta,
  requiresKeyframe,
} from "./state-delta";
import { SoundEffect } from "../engine/content/sound-effects";
import { Game } from "../engine/core/game";
import { MonsterEntity } from "../engine/entities/monster-entity";

type AnyEntity = SerializedState["entities"][number];

function entity(id: string, x: number, hp = 10): AnyEntity {
  return {
    id,
    kind: EntityKind.MONSTER,
    worldX: x,
    worldY: 0,
    hp,
    type: "RAT",
  } as unknown as AnyEntity;
}
function player(id: string, x: number, hp = 100): SerializedState["player"] {
  return {
    id,
    kind: EntityKind.PLAYER,
    worldX: x,
    worldY: 0,
    hp,
    weapon: 1,
  } as unknown as SerializedState["player"];
}

function baseState(): SerializedState {
  return {
    depth: 1,
    worldSpaceId: "megacorp",
    worldPlaneId: "floor-1",
    levelKind: "dungeon",
    simulationSeed: 12345,
    relationships: [],
    consumedSpawnMarkers: [],
    portals: [],
    signs: [],
    memorials: [],
    plane: {
      width: 2,
      height: 2,
      ground: [
        GroundType.FLOOR,
        GroundType.FLOOR,
        GroundType.FLOOR,
        GroundType.FLOOR,
      ],
      structure: [
        StructureType.WALL,
        StructureType.NONE,
        StructureType.NONE,
        StructureType.WALL,
      ],
      fixture: [
        FixtureType.NONE,
        FixtureType.NONE,
        FixtureType.NONE,
        FixtureType.NONE,
      ],
      elevation: [0, 0, 0, 0],
      damage: [0, 0, 0, 0],
    },
    floorVariant: 0,
    wallSet: "concrete",
    playerStart: [0, 0],
    stairsDown: [1, 1],
    stairsUp: null,
    player: player("p1", 10),
    players: [player("p1", 10)],
    entities: [player("p1", 10), entity("e1", 5), entity("e2", 7)],
    explored: [0, 1],
    exploredByPlayer: { p1: [0, 1] },
    enhancedVision: false,
    godMode: false,
    story: ["hello"],
    levels: [],
    clock: { ticks: 8_000 },
    sim: { nowTick: 100, mode: "REALTIME", timeScale: 1, targetTimeScale: 1 },
    multiplayer: { mode: "online", localPlayerId: "p1" },
    sounds: [],
    alerts: [],
    callouts: [],
    effects: [],
  };
}

/** Cross the JSON wire boundary and reconstruct entity order and explored sets. */
function roundTrip(base: SerializedState, next: SerializedState): void {
  const delta = JSON.parse(JSON.stringify(computeStateDelta(base, next, 2, 1)));
  const got = applyStateDelta(base, delta);

  for (const key of ["entities", "players"] as const) {
    expect(got[key]).toEqual(next[key]);
  }
  expect(new Set(got.explored)).toEqual(new Set(next.explored));

  const strip = (s: SerializedState) => {
    const { entities, players, explored, ...rest } = s;
    void entities;
    void players;
    void explored;
    return rest;
  };
  expect(strip(got)).toEqual(strip(next));
}

describe("computeStateDelta / applyStateDelta", () => {
  it("round-trips an unchanged state", () => {
    roundTrip(baseState(), baseState());
  });

  it("round-trips a moved/damaged entity", () => {
    const next = baseState();
    next.entities[1] = entity("e1", 6, 8);
    next.sim = { ...next.sim, nowTick: 101 };
    roundTrip(baseState(), next);
  });

  it("round-trips entity add and removal", () => {
    const next = baseState();
    next.entities = [player("p1", 10), entity("e2", 7), entity("e3", 9)];
    roundTrip(baseState(), next);
  });

  it("round-trips medkit pickup data over the entity delta", () => {
    const next = baseState();
    next.entities.push({
      id: "medkit-1",
      kind: EntityKind.ITEM,
      worldX: 14,
      worldY: 16,
      type: ItemType.MEDKIT,
      name: "Medkit",
      heal: 10,
    } as unknown as AnyEntity);

    roundTrip(baseState(), next);
  });

  it("round-trips local player movement", () => {
    const next = baseState();
    next.player = player("p1", 12);
    next.players = [player("p1", 12)];
    roundTrip(baseState(), next);
  });

  it("round-trips explored growth", () => {
    const next = baseState();
    next.explored = [0, 1, 2, 3];
    roundTrip(baseState(), next);
  });

  it("round-trips explored set removals even with additions", () => {
    const next = baseState();
    // Simulate removing 1 (from base [0, 1]) and adding 2, 3, 4
    next.explored = [0, 2, 3, 4];
    roundTrip(baseState(), next);
  });

  it("round-trips exploredByPlayer growth", () => {
    const next = baseState();
    next.exploredByPlayer = { p1: [0, 1, 2] };
    roundTrip(baseState(), next);
  });

  it("round-trips exploredByPlayer removals", () => {
    const next = baseState();
    next.exploredByPlayer = { p1: [0] };
    roundTrip(baseState(), next);
  });

  it("round-trips exploredByPlayer new player", () => {
    const next = baseState();
    next.exploredByPlayer = { p1: [0, 1], p2: [3, 4] };
    roundTrip(baseState(), next);
  });

  it("round-trips exploredByPlayer deleted player", () => {
    const next = baseState();
    next.exploredByPlayer = {};
    roundTrip(baseState(), next);
  });

  // A player that joins is given an empty explored set before its first FOV
  // pass, so the delta has to create the entry even with nothing to add.
  it("round-trips a joining player whose explored set is still empty", () => {
    const next = baseState();
    next.exploredByPlayer = { p1: [0, 1], p2: [] };
    roundTrip(baseState(), next);
  });

  it("round-trips changes in every world-plane layer", () => {
    const next = baseState();
    next.plane.ground[0] = GroundType.WATER_SHALLOW;
    next.plane.structure[1] = StructureType.WALL;
    next.plane.fixture[2] = FixtureType.STAIRS_DOWN;
    next.plane.elevation[2] = 3;
    next.plane.damage[3] = 2;
    roundTrip(baseState(), next);
  });

  it("round-trips building placement, edit, and clearing", () => {
    const shed = {
      id: "b-1",
      blueprint: "shed",
      rotation: 0,
      x: 1,
      y: 1,
      version: 1,
    };
    const built = baseState();
    built.plane.buildings = [shed];
    roundTrip(baseState(), built);

    const rotated = baseState();
    rotated.plane.buildings = [{ ...shed, rotation: 2, version: 2 }];
    roundTrip(built, rotated);
    expect(
      computeStateDelta(built, built, 2, 1).planeChanges?.buildings,
    ).toBeUndefined();

    const cleared = JSON.parse(
      JSON.stringify(computeStateDelta(built, baseState(), 2, 1)),
    );
    expect(cleared.planeChanges.buildings).toEqual([]);
    expect(applyStateDelta(built, cleared).plane.buildings).toBeUndefined();
  });

  it("round-trips scalar changes", () => {
    const next = baseState();
    next.godMode = true;
    next.floorVariant = 2;
    next.story = ["new", "hello"];
    roundTrip(baseState(), next);
  });

  it("round-trips levels", () => {
    const next = baseState();
    next.levels = [
      {
        depth: 1,
        worldSpaceId: "space",
        worldPlaneId: "plane",
        levelKind: "dungeon",
        plane: next.plane,
        portals: [],
        signs: [],
        memorials: [],
        floorVariant: 0,
        wallSet: "concrete",
        stairsDown: [1, 1],
        stairsUp: null,
        explored: [],
        exploredByPlayer: {},
        entities: [],
        consumedSpawnMarkers: [],
        enhancedVision: false,
      },
    ];
    roundTrip(baseState(), next);
  });

  it("round-trips conversation, social-fact clearing, and relationships", () => {
    const base = baseState();
    base.socialFacts = { npc: { flags: { met: true } } };
    const next = baseState();
    next.conversation = {
      speakerId: "npc",
      speakerName: "Marda",
      portraitKey: "workshop-builder",
      text: "Hello.",
      choices: [],
      canContinue: true,
      allowFreeText: false,
      revision: 1,
    };
    next.relationships = [
      {
        source: "p1",
        target: "npc",
        affinity: 10,
        fear: 0,
        grievance: 0,
      },
    ];
    roundTrip(base, next);
  });

  it("round-trips shared signs and private sign-reader state", () => {
    const next = baseState();
    next.signs = [
      {
        id: "outside/surface:sign:park-welcome",
        definitionId: "surface.park-welcome",
        x: 13,
        y: 58,
      },
    ];
    next.activeSign = {
      id: "outside/surface:sign:park-welcome",
      title: "Civic Park",
      text: "Welcome back, builder.",
      artKey: "park-wayfinding",
    };
    roundTrip(baseState(), next);

    const closed = { ...next, activeSign: undefined };
    const clearDelta = computeStateDelta(next, closed, 3, 2);
    expect(applyStateDelta(next, clearDelta).activeSign).toBeUndefined();
  });

  it("round-trips consumed spawn-marker provenance", () => {
    const next = baseState();
    next.consumedSpawnMarkers = ["outside/surface:workshop@57,56:marker:4"];
    roundTrip(baseState(), next);
  });

  it("round-trips spatial sound metadata", () => {
    const next = baseState();
    next.sounds = [
      {
        effect: SoundEffect.MUTANT_EAT,
        worldX: 320,
        worldY: 640,
        maxDistancePx: 480,
        minimumVolumeScale: 0.2,
      },
    ];
    roundTrip(baseState(), next);
  });

  it("round-trips ephemeral world callouts on every delta", () => {
    const next = baseState();
    next.callouts = [
      {
        id: "callout-1",
        kind: "thought",
        speakerId: "p1",
        text: "Maybe this way…",
        worldX: 10,
        worldY: 20,
        priority: "normal",
      },
    ];
    roundTrip(baseState(), next);
  });

  it("round-trips ephemeral player alerts on every delta", () => {
    const next = baseState();
    next.alerts = [
      {
        message: "*click* Out of ammo!",
        durationMs: 2_000,
        audiencePlayerIds: ["p1"],
      },
    ];

    roundTrip(baseState(), next);
  });

  it("round-trips a joining player", () => {
    const next = baseState();
    next.players = [player("p1", 10), player("p2", 20)];
    next.entities = [...baseState().entities, player("p2", 20)];
    roundTrip(baseState(), next);
  });

  it("omits unchanged fields from the delta", () => {
    const next = baseState();
    next.entities[1] = entity("e1", 6);
    const delta = computeStateDelta(baseState(), next, 2, 1);
    expect(delta.planeChanges).toBeUndefined();
    expect(delta.entitiesRemoved).toBeUndefined();
    expect(delta.entitiesUpserted).toHaveLength(1);
    expect(delta.baseSeq).toBe(1);
    expect(delta.seq).toBe(2);
  });

  it("round-trips simulationSeed", () => {
    const next = baseState();
    next.simulationSeed = 999;
    roundTrip(baseState(), next);
  });

  // The module contract (state-delta.ts header) is that big static fields like
  // `levels` are only re-sent when they actually change. Round-tripping alone
  // is also satisfied by assigning `levels` unconditionally, which would put a
  // full snapshot of every visited level on the wire every tick.
  it("omits unchanged levels from the delta", () => {
    const next = baseState();
    next.entities[1] = entity("e1", 6);
    const delta = computeStateDelta(baseState(), next, 2, 1);
    expect(delta.levels).toBeUndefined();
  });
});

describe("requiresKeyframe", () => {
  it("requires a keyframe when depth changes", () => {
    const next = baseState();
    next.depth = 2;
    expect(requiresKeyframe(baseState(), next)).toBe(true);
  });

  it("requires a keyframe when identity changes at the same depth", () => {
    const next = baseState();
    next.worldSpaceId = "caves";
    next.worldPlaneId = "entry";
    expect(requiresKeyframe(baseState(), next)).toBe(true);
  });

  it("requires a keyframe when the plane shape changes", () => {
    const next = baseState();
    next.plane.width = 1;
    next.plane.height = 1;
    next.plane.ground = [GroundType.FLOOR];
    next.plane.structure = [StructureType.NONE];
    next.plane.fixture = [FixtureType.NONE];
    next.plane.elevation = [0];
    next.plane.damage = [0];
    expect(requiresKeyframe(baseState(), next)).toBe(true);
  });

  it("requires a keyframe when a plane layer is malformed", () => {
    const next = baseState();
    next.plane.damage = [0];
    expect(requiresKeyframe(baseState(), next)).toBe(true);
  });

  it("does not require a keyframe for same-shape changes", () => {
    const next = baseState();
    next.entities[1] = entity("e1", 6);
    expect(requiresKeyframe(baseState(), next)).toBe(false);
  });
});

describe("state-delta array ordering", () => {
  it.each([
    ["append", ["p1", "p2", "p3", "p4"]],
    ["remove", ["p1", "p3"]],
    ["remove and append", ["p1", "p3", "p4"]],
    ["remove all", []],
  ])("omits redundant order payloads on %s", (_name, ids) => {
    const base = baseState();
    base.entities = base.players = [
      player("p1", 1),
      player("p2", 2),
      player("p3", 3),
    ];
    const next = baseState();
    next.entities = next.players = (ids as string[]).map((id) => player(id, 5));

    const delta = computeStateDelta(base, next, 2, 1);
    expect(delta.entityOrder).toBeUndefined();
    expect(delta.playerOrder).toBeUndefined();
    roundTrip(base, next);
  });

  it.each([
    ["reorder", ["p3", "p1", "p2"]],
    ["prepend", ["p4", "p1", "p2", "p3"]],
    ["replace in place", ["p1", "p4", "p3"]],
  ])("sends required entity and player order on %s", (_name, ids) => {
    const base = baseState();
    base.entities = base.players = [
      player("p1", 1),
      player("p2", 2),
      player("p3", 3),
    ];
    const next = baseState();
    next.entities = next.players = (ids as string[]).map((id) => player(id, 5));

    const delta = computeStateDelta(base, next, 2, 1);
    expect(delta.entityOrder).toEqual(ids);
    expect(delta.playerOrder).toEqual(ids);
    roundTrip(base, next);
  });

  it("preserves entity array order when only reordered", () => {
    const e1 = entity("e1", 1) as unknown as Entity;
    const e2 = entity("e2", 2) as unknown as Entity;
    const e3 = entity("e3", 3) as unknown as Entity;

    const base = baseState();
    base.entities = [e1, e2, e3];

    const next = baseState();
    next.entities = [e1, e3, e2];

    const delta = computeStateDelta(base, next, 2, 1);
    const applied = applyStateDelta(base, delta);

    expect(applied.entities.map((e) => e.id)).toEqual(["e1", "e3", "e2"]);
    expect(delta.entityOrder).toEqual(["e1", "e3", "e2"]);
  });
});

/**
 * Entity change detection is structural, not reference- or key-order-based.
 *
 * `computeStateDelta` compares each entity against the per-client baseline to
 * decide whether to resend it. The server stores the previous serialized
 * snapshot as that baseline, so the two sides are always structurally equal
 * but never identical objects, and every nested field must be inspected. A
 * change that the comparison misses is never sent, and the client silently
 * keeps a stale value until the next keyframe.
 */
describe("state-delta entity change detection", () => {
  /** A monster carrying the nested array/object fields real entities have. */
  function richEntity(
    id: string,
    overrides: Record<string, unknown> = {},
  ): Entity {
    return {
      id,
      kind: EntityKind.MONSTER,
      type: "RAT",
      worldX: 5,
      worldY: 7,
      hp: 10,
      flags: ["FAST"],
      path: [1, 2, 3],
      carriedItems: [{ type: ItemType.MEDKIT, count: 1 }],
      ...overrides,
    } as unknown as Entity;
  }

  function upsertedIds(base: Entity[], next: Entity[]): string[] {
    const baseSt = baseState();
    baseSt.entities = base;
    const nextSt = baseState();
    nextSt.entities = next;
    const delta = computeStateDelta(baseSt, nextSt, 2, 1);
    return (delta.entitiesUpserted ?? []).map((e) => e.id);
  }

  it("resends nothing when a structurally equal copy replaces the baseline", () => {
    // The production shape: distinct objects, identical contents.
    expect(upsertedIds([richEntity("e1")], [richEntity("e1")])).toEqual([]);
  });

  it("detects a changed scalar field", () => {
    expect(
      upsertedIds([richEntity("e1")], [richEntity("e1", { hp: 4 })]),
    ).toEqual(["e1"]);
  });

  it("detects a changed element inside a nested array", () => {
    expect(
      upsertedIds([richEntity("e1")], [richEntity("e1", { path: [1, 9, 3] })]),
    ).toEqual(["e1"]);
  });

  it("detects a nested array that changed length", () => {
    expect(
      upsertedIds([richEntity("e1")], [richEntity("e1", { path: [1, 2] })]),
    ).toEqual(["e1"]);
  });

  it("detects a reordered nested array", () => {
    expect(
      upsertedIds([richEntity("e1")], [richEntity("e1", { path: [3, 2, 1] })]),
    ).toEqual(["e1"]);
  });

  it("detects a changed field inside a nested object", () => {
    expect(
      upsertedIds(
        [richEntity("e1")],
        [
          richEntity("e1", {
            carriedItems: [{ type: ItemType.MEDKIT, count: 2 }],
          }),
        ],
      ),
    ).toEqual(["e1"]);
  });

  it("detects a removed property", () => {
    const stripped = richEntity("e1");
    delete (stripped as unknown as Record<string, unknown>).flags;
    expect(upsertedIds([richEntity("e1")], [stripped])).toEqual(["e1"]);
  });

  it("detects an added property", () => {
    const stripped = richEntity("e1");
    delete (stripped as unknown as Record<string, unknown>).flags;
    expect(upsertedIds([stripped], [richEntity("e1")])).toEqual(["e1"]);
  });

  it("detects a property whose value changed to null", () => {
    expect(
      upsertedIds([richEntity("e1")], [richEntity("e1", { path: null })]),
    ).toEqual(["e1"]);
  });

  it("detects differing keys that both hold undefined", () => {
    // Key counts match here, so only a per-key presence check separates them.
    const base = richEntity("e1", { aimX: undefined });
    const next = richEntity("e1", { aimY: undefined });
    expect(upsertedIds([base], [next])).toEqual(["e1"]);
  });

  it("ignores key order, which carries no meaning on the wire", () => {
    const reordered = {
      carriedItems: [{ type: ItemType.MEDKIT, count: 1 }],
      path: [1, 2, 3],
      flags: ["FAST"],
      hp: 10,
      worldY: 7,
      worldX: 5,
      type: "RAT",
      kind: EntityKind.MONSTER,
      id: "e1",
    } as unknown as Entity;
    expect(upsertedIds([richEntity("e1")], [reordered])).toEqual([]);
  });
});

/**
 * `baseState()` with **every** top-level field given a different value,
 * including the three optional per-player views a full serialize leaves
 * undefined.
 *
 * Every other round-trip test in this file varies exactly one field. That
 * makes a field `StateDelta` forgets invisible: `computeStateDelta` omits it,
 * `applyStateDelta` leaves the baseline's copy in place, and because the
 * baseline and the target agree on it anyway, the assertion still passes. It
 * is how `simulationSeed` and `levels` each reached `main` unsynced, and why
 * `.jules/invariant.md` carries the same "add corresponding diff/patch logic"
 * prevention note twice.
 */
function fullyChangedState(): SerializedState {
  return {
    depth: 2,
    worldSpaceId: "caves",
    worldPlaneId: "cavern-1",
    levelKind: "outside",
    simulationSeed: 67890,
    relationships: [
      { source: "p1", target: "npc-1", affinity: 1, fear: 2, grievance: 3 },
    ],
    consumedSpawnMarkers: ["spawn-marker-1"],
    portals: [
      {
        id: "portal-1",
        kind: "cave-mouth",
        source: { spaceId: "caves", planeId: "cavern-1", x: 1, y: 1 },
        destination: {
          spaceId: "megacorp",
          planeId: "floor-1",
          entry: "stairs-up",
        },
      },
    ],
    signs: [{ id: "sign-1", definitionId: "trailhead", x: 0, y: 1 }],
    memorials: [
      {
        id: "memorial:p1:9",
        playerId: "p1",
        name: "Ada",
        cause: "Fell 2 floors",
        x: 1,
        y: 1,
        tick: 9,
        clockTicks: 8009,
        depth: 2,
        score: 30,
      },
    ],
    plane: {
      width: 2,
      height: 2,
      ground: [
        GroundType.GRASS,
        GroundType.FLOOR,
        GroundType.GRASS,
        GroundType.FLOOR,
      ],
      structure: [
        StructureType.NONE,
        StructureType.WALL,
        StructureType.WALL,
        StructureType.NONE,
      ],
      fixture: [
        FixtureType.FLOWERS,
        FixtureType.NONE,
        FixtureType.NONE,
        FixtureType.NONE,
      ],
      elevation: [1, 0, 0, -1],
      damage: [2, 0, 0, 1],
      buildings: [
        { id: "b-1", blueprint: "shed", rotation: 0, x: 1, y: 1, version: 1 },
      ],
    },
    floorVariant: 3,
    wallSet: "wood",
    playerStart: [1, 1],
    stairsDown: [0, 1],
    stairsUp: [1, 0],
    player: player("p1", 42, 55),
    players: [player("p1", 42, 55), player("p2", 8, 90)],
    entities: [player("p1", 42, 55), entity("e2", 9), entity("e3", 4)],
    explored: [2, 3],
    exploredByPlayer: { p1: [2, 3], p2: [0] },
    enhancedVision: true,
    godMode: true,
    story: ["the workshop lights came back on"],
    conversation: {
      speakerId: "npc-1",
      speakerName: "Mabel",
      portraitKey: "mabel",
      text: "the greenhouse needs a new pane",
      choices: [{ id: "yes", label: "I can fetch one" }],
      canContinue: false,
      allowFreeText: false,
      revision: 1,
    },
    activeSign: {
      id: "sign-1",
      title: "trailhead",
      text: "the orchard is two miles east",
      artKey: "wooden-post",
    },
    socialFacts: { "npc-1": { flags: { met: true } } },
    levels: [
      {
        depth: 1,
        worldSpaceId: "megacorp",
        worldPlaneId: "floor-1",
        levelKind: "dungeon",
        plane: baseState().plane,
        portals: [],
        signs: [],
        memorials: [],
        floorVariant: 0,
        wallSet: "concrete",
        stairsDown: [1, 1],
        stairsUp: null,
        explored: [0],
        exploredByPlayer: { p1: [0] },
        entities: [],
        consumedSpawnMarkers: [],
        enhancedVision: false,
      },
    ],
    clock: { ticks: 12_345 },
    sim: {
      nowTick: 200,
      mode: "PLANNING",
      timeScale: 0.5,
      targetTimeScale: 0.25,
    },
    multiplayer: { mode: "offline", localPlayerId: "p2" },
    sounds: [{ effect: SoundEffect.SHOOT, worldX: 1, worldY: 2 }],
    alerts: [{ message: "the kettle is boiling" }],
    callouts: [
      {
        id: "callout-1",
        kind: "speech",
        text: "over here",
        worldX: 1,
        worldY: 2,
        priority: "normal",
      },
    ],
    effects: [
      {
        id: "effect-1",
        type: "explosion",
        worldX: 3,
        worldY: 4,
        ageTicks: 1,
        durationTicks: 5,
      },
    ],
  };
}

describe("StateDelta field coverage", () => {
  it("carries every top-level field through a single delta", () => {
    const base = baseState();
    const next = fullyChangedState();

    // Guard: the fixture is only an oracle while it really does change every
    // field. A field added to `SerializedState` and copied into
    // `fullyChangedState()` verbatim would round-trip for the wrong reason.
    const unchanged = (Object.keys(next) as Array<keyof SerializedState>)
      .filter((key) => JSON.stringify(base[key]) === JSON.stringify(next[key]))
      .sort();
    expect(unchanged).toEqual([]);

    roundTrip(base, next);
  });

  it("varies every field a real serialized state carries", () => {
    const game = new Game({ mode: "online" });
    game.reset(1);
    const shipped = game.serializeForPlayer(game.getState().player.id);

    const covered = new Set(Object.keys(fullyChangedState()));
    const missing = Object.keys(shipped)
      .filter((key) => !covered.has(key))
      .sort();

    // Adding a field to `SerializedState` lands it here first. Vary it in
    // `fullyChangedState()`, and the round-trip above will then hold you to
    // giving `state-delta.ts` the diff and patch logic to carry it.
    expect(missing).toEqual([]);
  });
});

it("replicates an equipped Tri-Corne Helm and a grazing animal's flight state", () => {
  const base = baseState();
  const nextPlayer: SerializedState["player"] = {
    ...base.player,
    equipment: {
      helmet: { type: ItemType.TRI_CORNE_HAT, rarity: "legendary" },
    },
  };
  const triCorne = {
    ...new MonsterEntity(3, 4, MonsterType.TRI_CORNE, 0),
    id: "tri-corne",
    gridX: 3,
    gridY: 4,
    triCorne: { flight: { x: -1, y: 0, untilTick: 83, fromShot: true } },
  };
  const next = {
    ...base,
    player: nextPlayer,
    players: [nextPlayer],
    entities: [nextPlayer, ...base.entities.slice(1), triCorne],
  };
  const delta = computeStateDelta(base, next, 2, 1);
  const decoded = applyStateDelta(base, JSON.parse(JSON.stringify(delta)));
  expect(decoded.player.equipment).toEqual(nextPlayer.equipment);
  expect(decoded.players?.[0].equipment).toEqual(nextPlayer.equipment);
  expect(decoded.entities.find((entry) => entry.id === triCorne.id)).toEqual(
    triCorne,
  );
});
