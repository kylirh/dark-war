/**
 * State delta encoding for multiplayer broadcasts.
 *
 * The server serializes the full authoritative `SerializedState` for each
 * player every tick (as it always has). Instead of sending that whole blob
 * 20×/sec, it diffs the new state against a per-client baseline and sends
 * only what changed. The client applies the delta onto its own baseline to
 * reconstruct an identical full `SerializedState`, then hands it to the
 * existing `Game.deserialize()` path — so the delta layer is purely a
 * transport optimization and both ends keep working with whole states.
 *
 * Transport is WebSocket (ordered, reliable), so deltas never arrive out of
 * order or get dropped. The only divergence risk is a bug in apply; periodic
 * keyframes (`state_full`) re-baseline and self-heal.
 *
 * Big static fields (world-plane layers, `levels`, and level descriptors) are
 * only re-sent when they actually change. A plane shape or depth change means
 * a level transition, which forces a fresh keyframe rather than a delta.
 */

import {
  SerializedState,
  Player,
  Entity,
  Effect,
  LevelKind,
  SerializedWorldPlane,
  WallSet,
} from "../engine/types";

export interface WorldPlaneDelta {
  ground?: Array<[number, number]>;
  structure?: Array<[number, number]>;
  fixture?: Array<[number, number]>;
  elevation?: Array<[number, number]>;
  damage?: Array<[number, number]>;
  plots?: NonNullable<SerializedWorldPlane["plots"]>;
  /** Whole building list when it changed; `[]` clears every placement. */
  buildings?: NonNullable<SerializedWorldPlane["buildings"]>;
  farmSubsecondTicks?: number;
}

export interface StateDelta {
  /** Monotonic id of this delta (per client). */
  seq: number;
  /** Baseline seq this delta must be applied onto. */
  baseSeq: number;

  // Whole-value fields, present only when changed since the baseline.
  depth?: number;
  worldSpaceId?: string;
  worldPlaneId?: string;
  levelKind?: LevelKind;
  simulationSeed?: number;
  floorVariant?: number;
  wallSet?: WallSet;
  portals?: SerializedState["portals"];
  playerStart?: [number, number];
  stairsDown?: [number, number];
  stairsUp?: [number, number] | null;
  enhancedVision?: boolean;
  godMode?: boolean;
  player?: Player;
  story?: string[];
  /** Per-player conversation view; `null` means "conversation ended". */
  conversation?: SerializedState["conversation"] | null;
  /** Shared sparse sign placements for the current world plane. */
  signs?: SerializedState["signs"];
  /** Shared gravestones for the current world plane. */
  memorials?: SerializedState["memorials"];
  /** Per-player sign reader view; `null` means "reader closed". */
  activeSign?: SerializedState["activeSign"] | null;
  /** `null` clears facts after an authoritative reset. */
  socialFacts?: SerializedState["socialFacts"] | null;
  relationships?: SerializedState["relationships"];
  consumedSpawnMarkers?: string[];
  multiplayer?: SerializedState["multiplayer"];
  levels?: SerializedState["levels"];
  // `sim`, `clock`, `effects`, `sounds`, `alerts`, and `callouts` are tiny / ephemeral
  // and always sent.
  sim: SerializedState["sim"];
  clock: SerializedState["clock"];
  effects: Effect[];
  sounds: NonNullable<SerializedState["sounds"]>;
  alerts: NonNullable<SerializedState["alerts"]>;
  callouts: NonNullable<SerializedState["callouts"]>;

  // Array sub-diffs.
  entitiesUpserted?: Entity[];
  entitiesRemoved?: string[];
  entityOrder?: string[];
  playersUpserted?: Player[];
  playersRemoved?: string[];
  playerOrder?: string[];
  exploredAdded?: number[];
  exploredFull?: number[]; // sent instead of `added` when the set shrank
  exploredByPlayerAdded?: Record<string, number[]>;
  exploredByPlayerFull?: Record<string, number[]>;
  planeChanges?: WorldPlaneDelta;
}

/** True when the structural shape changed enough to require a keyframe. */
export function requiresKeyframe(
  base: SerializedState,
  next: SerializedState,
): boolean {
  return (
    base.depth !== next.depth ||
    base.worldSpaceId !== next.worldSpaceId ||
    base.worldPlaneId !== next.worldPlaneId ||
    base.plane.width !== next.plane.width ||
    base.plane.height !== next.plane.height ||
    !planeLayerLengthsEqual(base.plane, next.plane)
  );
}

/**
 * Computes a delta from a baseline state.
 *
 * **Constraint:** When an optional field is cleared, `computeStateDelta` must
 * assign `null` to the delta (e.g., `delta.field = next.field ?? null;`) rather
 * than `undefined`. `JSON.stringify` drops `undefined` keys entirely, so
 * `applyStateDelta` would never receive the update and the client would silently
 * inherit the stale value from its baseline.
 */
export function computeStateDelta(
  base: SerializedState,
  next: SerializedState,
  seq: number,
  baseSeq: number,
): StateDelta {
  const delta: StateDelta = {
    seq,
    baseSeq,
    sim: next.sim,
    clock: next.clock,
    effects: next.effects ?? [],
    sounds: next.sounds ?? [],
    alerts: next.alerts ?? [],
    callouts: next.callouts ?? [],
  };

  if (base.depth !== next.depth) delta.depth = next.depth;
  if (base.worldSpaceId !== next.worldSpaceId)
    delta.worldSpaceId = next.worldSpaceId;
  if (base.worldPlaneId !== next.worldPlaneId)
    delta.worldPlaneId = next.worldPlaneId;
  if (base.levelKind !== next.levelKind) delta.levelKind = next.levelKind;
  if (base.simulationSeed !== next.simulationSeed)
    delta.simulationSeed = next.simulationSeed;
  if (base.floorVariant !== next.floorVariant)
    delta.floorVariant = next.floorVariant;
  if (base.wallSet !== next.wallSet) delta.wallSet = next.wallSet;
  if (!shallowJsonEqual(base.portals, next.portals)) {
    delta.portals = next.portals;
  }
  if (!pairEqual(base.playerStart, next.playerStart))
    delta.playerStart = next.playerStart;
  if (!pairEqual(base.stairsDown, next.stairsDown))
    delta.stairsDown = next.stairsDown;
  if (!pairEqual(base.stairsUp ?? null, next.stairsUp ?? null)) {
    delta.stairsUp = next.stairsUp ?? null;
  }
  if (base.enhancedVision !== next.enhancedVision)
    delta.enhancedVision = next.enhancedVision;
  if (base.godMode !== next.godMode) delta.godMode = next.godMode;
  if (!shallowJsonEqual(base.player, next.player)) delta.player = next.player;
  if (!shallowJsonEqual(base.conversation, next.conversation)) {
    delta.conversation = next.conversation ?? null;
  }
  if (!shallowJsonEqual(base.signs ?? [], next.signs ?? [])) {
    delta.signs = next.signs ?? [];
  }
  if (!shallowJsonEqual(base.memorials ?? [], next.memorials ?? [])) {
    delta.memorials = next.memorials ?? [];
  }
  if (!shallowJsonEqual(base.activeSign, next.activeSign)) {
    delta.activeSign = next.activeSign ?? null;
  }
  if (!shallowJsonEqual(base.socialFacts, next.socialFacts)) {
    delta.socialFacts = next.socialFacts ?? null;
  }
  if (!shallowJsonEqual(base.relationships, next.relationships)) {
    delta.relationships = next.relationships;
  }
  if (!arraysEqual(base.consumedSpawnMarkers, next.consumedSpawnMarkers)) {
    delta.consumedSpawnMarkers = next.consumedSpawnMarkers;
  }
  if (!arraysEqual(base.story, next.story)) delta.story = next.story;
  if (!shallowJsonEqual(base.multiplayer, next.multiplayer)) {
    delta.multiplayer = next.multiplayer;
  }
  if (!shallowJsonEqual(base.levels, next.levels)) {
    delta.levels = next.levels;
  }

  const entityDiff = diffById(base.entities ?? [], next.entities ?? []);
  if (entityDiff.upserted.length > 0)
    delta.entitiesUpserted = entityDiff.upserted;
  if (entityDiff.removed.length > 0) delta.entitiesRemoved = entityDiff.removed;
  if (entityDiff.order) delta.entityOrder = entityDiff.order;

  const playerDiff = diffById(base.players ?? [], next.players ?? []);
  if (playerDiff.upserted.length > 0)
    delta.playersUpserted = playerDiff.upserted as Player[];
  if (playerDiff.removed.length > 0) delta.playersRemoved = playerDiff.removed;
  if (playerDiff.order) delta.playerOrder = playerDiff.order;

  const exploredDiff = diffExplored(base.explored ?? [], next.explored ?? []);
  if (exploredDiff.full) delta.exploredFull = next.explored ?? [];
  else if (exploredDiff.added.length > 0)
    delta.exploredAdded = exploredDiff.added;

  const exploredByPlayerDiff = diffExploredByPlayer(
    base.exploredByPlayer ?? {},
    next.exploredByPlayer ?? {},
  );
  if (exploredByPlayerDiff.full) {
    delta.exploredByPlayerFull = next.exploredByPlayer ?? {};
  } else if (Object.keys(exploredByPlayerDiff.added).length > 0) {
    delta.exploredByPlayerAdded = exploredByPlayerDiff.added;
  }

  const planeChanges = diffWorldPlane(base.plane, next.plane);
  if (planeChanges) delta.planeChanges = planeChanges;

  return delta;
}

export function applyStateDelta(
  base: SerializedState,
  delta: StateDelta,
): SerializedState {
  const next: SerializedState = {
    ...base,
    sim: delta.sim,
    clock: delta.clock,
    effects: delta.effects,
    sounds: delta.sounds,
    alerts: delta.alerts,
    callouts: delta.callouts,
  };

  if (delta.depth !== undefined) next.depth = delta.depth;
  if (delta.worldSpaceId !== undefined) next.worldSpaceId = delta.worldSpaceId;
  if (delta.worldPlaneId !== undefined) next.worldPlaneId = delta.worldPlaneId;
  if (delta.levelKind !== undefined) next.levelKind = delta.levelKind;
  if (delta.simulationSeed !== undefined)
    next.simulationSeed = delta.simulationSeed;
  if (delta.floorVariant !== undefined) next.floorVariant = delta.floorVariant;
  if (delta.wallSet !== undefined) next.wallSet = delta.wallSet;
  if (delta.portals !== undefined) next.portals = delta.portals;
  if (delta.playerStart) next.playerStart = delta.playerStart;
  if (delta.stairsDown !== undefined) next.stairsDown = delta.stairsDown;
  if (delta.stairsUp !== undefined) next.stairsUp = delta.stairsUp;
  if (delta.enhancedVision !== undefined)
    next.enhancedVision = delta.enhancedVision;
  if (delta.godMode !== undefined) next.godMode = delta.godMode;
  if (delta.player !== undefined) next.player = delta.player;
  if (delta.conversation !== undefined) {
    next.conversation = delta.conversation ?? undefined;
  }
  if (delta.signs !== undefined) next.signs = delta.signs;
  if (delta.memorials !== undefined) next.memorials = delta.memorials;
  if (delta.activeSign !== undefined) {
    next.activeSign = delta.activeSign ?? undefined;
  }
  if (delta.socialFacts !== undefined) {
    next.socialFacts = delta.socialFacts ?? undefined;
  }
  if (delta.relationships !== undefined) {
    next.relationships = delta.relationships;
  }
  if (delta.consumedSpawnMarkers !== undefined) {
    next.consumedSpawnMarkers = delta.consumedSpawnMarkers;
  }
  if (delta.story !== undefined) next.story = delta.story;
  if (delta.multiplayer !== undefined) next.multiplayer = delta.multiplayer;
  if (delta.levels !== undefined) next.levels = delta.levels;

  if (delta.entitiesUpserted || delta.entitiesRemoved || delta.entityOrder) {
    next.entities = applyById(
      base.entities ?? [],
      delta.entitiesUpserted,
      delta.entitiesRemoved,
      delta.entityOrder,
    );
  }
  if (delta.playersUpserted || delta.playersRemoved || delta.playerOrder) {
    next.players = applyById(
      base.players ?? [],
      delta.playersUpserted,
      delta.playersRemoved,
      delta.playerOrder,
    ) as Player[];
  }

  if (delta.exploredFull !== undefined) {
    next.explored = delta.exploredFull;
  } else if (delta.exploredAdded && delta.exploredAdded.length > 0) {
    next.explored = [...(base.explored ?? []), ...delta.exploredAdded];
  }

  if (delta.exploredByPlayerFull !== undefined) {
    next.exploredByPlayer = delta.exploredByPlayerFull;
  } else if (delta.exploredByPlayerAdded) {
    next.exploredByPlayer = { ...(base.exploredByPlayer ?? {}) };
    for (const [playerId, added] of Object.entries(
      delta.exploredByPlayerAdded,
    )) {
      next.exploredByPlayer[playerId] = [
        ...(next.exploredByPlayer[playerId] ?? []),
        ...added,
      ];
    }
  }

  if (delta.planeChanges) {
    next.plane = applyWorldPlaneDelta(base.plane, delta.planeChanges);
  }

  return next;
}

// ─── Diff helpers ────────────────────────────────────────────────────────────

const WORLD_PLANE_LAYER_KEYS = [
  "ground",
  "structure",
  "fixture",
  "elevation",
  "damage",
] as const;

function planeLayerLengthsEqual(
  base: SerializedWorldPlane,
  next: SerializedWorldPlane,
): boolean {
  return WORLD_PLANE_LAYER_KEYS.every(
    (key) => base[key].length === next[key].length,
  );
}

function diffWorldPlane(
  base: SerializedWorldPlane,
  next: SerializedWorldPlane,
): WorldPlaneDelta | undefined {
  const delta: WorldPlaneDelta = {};
  let changed = false;
  for (const key of WORLD_PLANE_LAYER_KEYS) {
    const changes = diffIndexed(base[key], next[key]);
    if (changes.length > 0) {
      delta[key] = changes;
      changed = true;
    }
  }
  if (base.farmSubsecondTicks !== next.farmSubsecondTicks) {
    delta.farmSubsecondTicks = next.farmSubsecondTicks ?? 0;
    changed = true;
  }
  if (!shallowJsonEqual(base.plots ?? [], next.plots ?? [])) {
    delta.plots = next.plots ?? [];
    changed = true;
  }
  if (!shallowJsonEqual(base.buildings ?? [], next.buildings ?? [])) {
    delta.buildings = next.buildings ?? [];
    changed = true;
  }
  return changed ? delta : undefined;
}

function applyWorldPlaneDelta(
  base: SerializedWorldPlane,
  delta: WorldPlaneDelta,
): SerializedWorldPlane {
  const next: SerializedWorldPlane = { ...base };
  if (delta.farmSubsecondTicks !== undefined)
    next.farmSubsecondTicks = delta.farmSubsecondTicks || undefined;
  if (delta.plots) next.plots = delta.plots.length ? delta.plots : undefined;
  if (delta.buildings) {
    next.buildings = delta.buildings.length ? delta.buildings : undefined;
  }
  for (const key of WORLD_PLANE_LAYER_KEYS) {
    const changes = delta[key];
    if (!changes || changes.length === 0) continue;
    const layer = base[key].slice();
    for (const [index, value] of changes) layer[index] = value;
    next[key] = layer;
  }
  return next;
}

function diffById(
  base: Entity[],
  next: Entity[],
): { upserted: Entity[]; removed: string[]; order?: string[] } {
  const baseById = new Map<string, Entity>();
  for (const entity of base) baseById.set(entity.id, entity);
  const nextIds = new Set<string>();

  const upserted: Entity[] = [];

  for (const entity of next) {
    nextIds.add(entity.id);
    const prior = baseById.get(entity.id);
    if (!prior || !shallowJsonEqual(prior, entity)) upserted.push(entity);
  }

  const removed: string[] = [];
  let naturalOrderIndex = 0;
  let orderChanged = false;
  for (const entity of base) {
    if (!nextIds.has(entity.id)) {
      removed.push(entity.id);
    } else if (next[naturalOrderIndex++]?.id !== entity.id) {
      orderChanged = true;
    }
  }
  // applyById keeps surviving entries in their original Map order and appends
  // new IDs. Ordinary spawns/removals already round-trip in that order, so only
  // send the full ID list when the authoritative order differs from it.
  for (const entity of next) {
    if (
      !baseById.has(entity.id) &&
      next[naturalOrderIndex++]?.id !== entity.id
    ) {
      orderChanged = true;
    }
  }

  return {
    upserted,
    removed,
    order: orderChanged ? next.map((entity) => entity.id) : undefined,
  };
}

function applyById(
  base: Entity[],
  upserted: Entity[] | undefined,
  removed: string[] | undefined,
  order: string[] | undefined,
): Entity[] {
  const byId = new Map<string, Entity>();
  for (const entity of base) byId.set(entity.id, entity);
  if (removed) for (const id of removed) byId.delete(id);
  if (upserted) for (const entity of upserted) byId.set(entity.id, entity);
  if (order) {
    const result: Entity[] = [];
    for (const id of order) {
      const entity = byId.get(id);
      if (entity) result.push(entity);
    }
    return result;
  }
  return Array.from(byId.values());
}

function diffExplored(
  base: number[],
  next: number[],
): { added: number[]; full: boolean } {
  const baseSet = new Set(base);
  const added: number[] = [];
  for (const index of next) {
    if (!baseSet.has(index)) added.push(index);
  }
  // If the set shrank (e.g. a level swap that didn't trip the keyframe path)
  // we can't express it as additions — fall back to sending the whole set.
  const full = base.length + added.length !== next.length;
  return { added, full };
}

function diffExploredByPlayer(
  base: Record<string, number[]>,
  next: Record<string, number[]>,
): { added: Record<string, number[]>; full: boolean } {
  const added: Record<string, number[]> = {};
  let full = false;

  for (const [playerId, nextExplored] of Object.entries(next)) {
    const baseExplored = base[playerId];
    const diff = diffExplored(baseExplored ?? [], nextExplored);
    if (diff.full) {
      full = true;
      break;
    }
    // A player missing from the baseline needs an entry even when it has
    // nothing explored yet, or the receiver never creates the key. Joining
    // players start with an empty set until their first FOV pass.
    if (diff.added.length > 0 || baseExplored === undefined) {
      added[playerId] = diff.added;
    }
  }

  // If a player was removed entirely, fall back to a full update
  if (!full) {
    for (const playerId of Object.keys(base)) {
      if (!(playerId in next)) {
        full = true;
        break;
      }
    }
  }

  return { added, full };
}

function diffIndexed(base: number[], next: number[]): Array<[number, number]> {
  const changes: Array<[number, number]> = [];
  for (let i = 0; i < next.length; i++) {
    if (next[i] !== base[i]) changes.push([i, next[i]]);
  }
  return changes;
}

function pairEqual(
  a: [number, number] | null,
  b: [number, number] | null,
): boolean {
  if (a === null || b === null) return a === b;
  return a[0] === b[0] && a[1] === b[1];
}

function arraysEqual<T>(a: T[] | undefined, b: T[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function shallowJsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  ) {
    return false;
  }

  const isArrayA = Array.isArray(a);
  const isArrayB = Array.isArray(b);
  if (isArrayA !== isArrayB) return false;

  if (isArrayA) {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
      if (!shallowJsonEqual(arrA[i], arrB[i])) return false;
    }
    return true;
  }

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;

  let countA = 0;
  for (const key in objA) {
    if (Object.prototype.hasOwnProperty.call(objA, key)) {
      countA++;
      if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
      const valA = objA[key];
      const valB = objB[key];
      if (valA !== valB && !shallowJsonEqual(valA, valB)) {
        return false;
      }
    }
  }

  let countB = 0;
  for (const key in objB) {
    if (Object.prototype.hasOwnProperty.call(objB, key)) countB++;
  }

  return countA === countB;
}
