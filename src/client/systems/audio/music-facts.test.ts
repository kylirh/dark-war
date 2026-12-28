/** Verifies how game state becomes the facts that choose the music. */

import { describe, expect, it } from "vitest";
import { Game } from "../../../engine/core/game";
import { MonsterEntity } from "../../../engine/entities/monster-entity";
import { MonsterType } from "../../../engine/types";
import { idxFor } from "../../../engine/utils/helpers";
import { ambienceFor } from "./ambience";
import { musicFactsFor } from "./music-facts";

function dungeon() {
  const game = new Game({ mode: "offline" });
  game.reset(1);
  const state = game.getState();
  state.entityManager.destroyWhere((e) => e instanceof MonsterEntity);
  const spawn = (type: MonsterType, hp: number, alert = 100): MonsterEntity => {
    const { gridX, gridY } = state.player;
    const monster = new MonsterEntity(gridX + 1, gridY, type, 1);
    monster.hp = monster.hpMax = hp;
    monster.alertLevel = alert;
    state.entityManager.spawn(monster);
    state.visible.add(idxFor(gridX + 1, gridY, state.mapWidth));
    return monster;
  };
  return { state, spawn };
}

describe("musicFactsFor", () => {
  it("names the place and time of day", () => {
    const { state } = dungeon();
    expect(musicFactsFor(state).place).toBe("offices");
    const outside = new Game({ mode: "offline" });
    outside.reset(0);
    expect(musicFactsFor(outside.getState())).toMatchObject({
      place: "surface",
      driving: false,
      dead: false,
      danger: 0,
    });
  });

  it("keeps a lone frail creature below combat level", () => {
    const { state, spawn } = dungeon();
    spawn(MonsterType.RAT, 3);
    expect(musicFactsFor(state).danger).toBeLessThanOrEqual(0.5);
    spawn(MonsterType.MUTANT, 20);
    expect(musicFactsFor(state).danger).toBeGreaterThan(0.6);
  });

  it("feels no danger from pets, however close", () => {
    const { state, spawn } = dungeon();
    spawn(MonsterType.WILD_DOG, 20).friendly = true;
    expect(musicFactsFor(state).danger).toBe(0);
  });

  it("calls a crowd overwhelming, but not one that is unaware", () => {
    const { state, spawn } = dungeon();
    for (let i = 0; i < 5; i++) spawn(MonsterType.MUTANT, 20, 0);
    expect(musicFactsFor(state).overwhelming).toBe(false);
    for (let i = 0; i < 5; i++) spawn(MonsterType.MUTANT, 20);
    expect(musicFactsFor(state).overwhelming).toBe(true);
  });
});

describe("ambienceFor", () => {
  it("gives each kind of place its own bed", () => {
    const { state } = dungeon();
    expect(Object.keys(ambienceFor(state))).toContain("amb-office");
    for (const [space, bed] of [
      ["caves", "amb-cave"],
      ["xennon-mine", "amb-cave"],
      ["wasteland", "amb-night"],
      ["baddlar-spaceport", "amb-space"],
    ]) {
      state.worldSpaceId = space;
      expect(Object.keys(ambienceFor(state)), space).toContain(bed);
    }
  });
});
