/** Reads the game state into the few facts the music director needs. */

import { MONSTER_DEFS } from "../../../engine/content/monster-defs";
import { areaThemeFor } from "../../../engine/content/area-theme-defs";
import { getWorldTime } from "../../../engine/core/world-clock";
import {
  PARK_GROTTO_ADDRESS,
  UPPER_MINE_ADDRESS,
} from "../../../engine/core/area-regions";
import { taurus } from "../../../engine/entities/vehicle-entity";
import {
  Bullet,
  CELL_CONFIG,
  Entity,
  EntityKind,
  GameState,
  Monster,
} from "../../../engine/types";
import { idxFor } from "../../../engine/utils/helpers";
import { wrapDelta } from "../../../engine/utils/wrap";
import { MusicFacts, MusicPlace } from "./music-director";

const MEGACORP = "megacorp";
/** A lone creature this frail makes the music wary, not violent. */
const FRAIL_HP = 6;
const CROWD = 5;
const ALERTED = 10;
const BULLET_DANGER_PX = CELL_CONFIG.w * 5;

export function musicFactsFor(state: GameState): MusicFacts {
  return {
    place: placeFor(state),
    phase: getWorldTime(state).phase,
    driving: !!taurus(state)?.seats.includes(state.player.id),
    dead: state.player.hp <= 0,
    ...dangerTo(state),
  };
}

/** Only creatures that can see and mean to harm the player count. */
function dangerTo(
  state: GameState,
): Pick<MusicFacts, "danger" | "overwhelming"> {
  const { player } = state;
  const sightPx = player.sight * CELL_CONFIG.w;
  let attackers = 0;
  let sturdy = false;
  let boss = false;
  let danger = 0;
  for (const entity of state.entities) {
    if (entity.kind === EntityKind.BULLET) {
      const incoming = entity.ownerId !== player.id;
      if (
        incoming &&
        distanceTo(state, entity) < BULLET_DANGER_PX &&
        isHostileShot(state, entity)
      )
        danger = 0.95;
      continue;
    }
    if (entity.kind !== EntityKind.MONSTER || !isAttacking(state, entity))
      continue;
    attackers++;
    danger = Math.max(danger, 1 - distanceTo(state, entity) / sightPx);
    if ((entity.hpMax ?? entity.hp) > FRAIL_HP) sturdy = true;
    if (MONSTER_DEFS[entity.type].miniboss) boss = true;
  }
  const serious = sturdy || attackers >= 3;
  return {
    danger: serious ? danger : Math.min(danger, 0.5),
    overwhelming: boss || attackers >= CROWD,
  };
}

function isAttacking(state: GameState, monster: Monster): boolean {
  return (
    monster.hp > 0 &&
    !monster.friendly &&
    !monster.peaceful &&
    (monster.alertLevel ?? 0) > ALERTED &&
    state.visible.has(idxFor(monster.gridX, monster.gridY, state.mapWidth))
  );
}

function isHostileShot(state: GameState, bullet: Bullet): boolean {
  const shooter = state.entities.find(({ id }) => id === bullet.ownerId);
  return shooter?.kind === EntityKind.MONSTER && !shooter.friendly;
}

function distanceTo(state: GameState, entity: Entity): number {
  const { player } = state;
  if (state.levelKind !== "outside")
    return Math.hypot(
      entity.worldX - player.worldX,
      entity.worldY - player.worldY,
    );
  return Math.hypot(
    wrapDelta(player.worldX, entity.worldX, state.mapWidth * CELL_CONFIG.w),
    wrapDelta(player.worldY, entity.worldY, state.mapHeight * CELL_CONFIG.h),
  );
}

function placeFor(state: GameState): MusicPlace {
  const space = state.worldSpaceId;
  if (space === MEGACORP)
    return areaThemeFor(MEGACORP, state.depth).id === "hydroponics"
      ? "hydroponics"
      : "offices";
  // Caves and mines borrow the hushed, dripping hydroponics music.
  const underground =
    space === PARK_GROTTO_ADDRESS.spaceId ||
    space === UPPER_MINE_ADDRESS.spaceId;
  return underground ? "hydroponics" : "surface";
}
