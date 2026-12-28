/** Turns authored prefab spawn markers into items and actors. */

import { ItemEntity } from "../entities/item-entity";
import { MonsterEntity } from "../entities/monster-entity";
import { Entity, ItemType, MonsterType } from "../types";
import type { StampedPrefabMarker } from "./semantic-prefab";

type MarkerSpawn = (x: number, y: number, depth: number) => Entity[];

/** Keyed by a marker's `darkwar.spawn` value. */
const MARKER_SPAWNS: Readonly<Record<string, MarkerSpawn>> = {
  "loot.cave-rest-stop": (x, y) => [
    new ItemEntity(x, y, ItemType.COOKIE),
    new ItemEntity(x, y, ItemType.COIN, 3),
  ],
  "loot.mine-survey-camp": (x, y) => [
    new ItemEntity(x, y, ItemType.PICKAXE),
    new ItemEntity(x, y, ItemType.METAL_SCRAPS, 3),
  ],
  "actor.utility-bot": (x, y, depth) => [
    new MonsterEntity(x, y, MonsterType.UTILITY_BOT, depth),
  ],
};

export function spawnPrefabMarkers(
  markers: readonly StampedPrefabMarker[],
  depth: number,
): Entity[] {
  return markers.flatMap((marker) => {
    if (marker.kind !== "spawn") return [];
    const key = String(marker.properties["darkwar.spawn"]);
    const spawn = MARKER_SPAWNS[key];
    if (!spawn) throw new Error(`No spawn is defined for marker ${key}`);
    return spawn(marker.worldX, marker.worldY, depth);
  });
}
