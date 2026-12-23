/** Settler daily life: routines, needs, interruptions, failures and friendship. */

import { describe, expect, it } from "vitest";
import { Game } from "../../core/game";
import {
  advanceWorldClock,
  getWorldTime,
  setWorldTime,
} from "../../core/world-clock";
import { ROUTINE_DEFS } from "../../content/routine-defs";
import { MonsterEntity } from "../../entities/monster-entity";
import {
  AgentGoal,
  EntityKind,
  EventType,
  GameState,
  Monster,
  MonsterType,
  TileType,
} from "../../types";
import { setPositionFromGrid } from "../../utils/helpers";
import { setStateTile } from "../../utils/state-tiles";
import { applyWallDamageAt } from "../../utils/walls";
import { Physics } from "../physics";
import { SIM_DT_MS } from "./constants";
import { endConversation, startConversation } from "./conversation";
import { isAsleep } from "./daily-life";
import { resolveTalk } from "./social";
import { stepSimulationTick } from "./tick";

interface World {
  game: Game;
  state: GameState;
  physics: Physics;
}

function worldAt(hour: number, seed = 7): World {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  return hostWorld(game, hour, seed);
}

function hostWorld(game: Game, hour?: number, seed?: number): World {
  const state = game.getState();
  if (seed !== undefined) state.simulationSeed = seed;
  if (hour !== undefined) {
    setWorldTime(state.clock, 0, hour);
    for (const entity of state.entities) {
      if (entity.needs) entity.needs.asOfHour = hour;
    }
  }
  const physics = new Physics();
  physics.rebuildAll(state);
  return { game, state, physics };
}

/** Advance like a host does: movement, one simulation tick, then the clock. */
function run(world: World, ticks: number, until?: () => boolean): boolean {
  const { state, physics } = world;
  for (let i = 0; i < ticks; i++) {
    if (until?.()) return true;
    physics.updatePhysics(state, SIM_DT_MS / 1000);
    stepSimulationTick(state);
    advanceWorldClock(state.clock, SIM_DT_MS);
    state.pendingSounds.length = 0;
  }
  return until?.() ?? true;
}

function settler(state: GameState, name: "Marda" | "Bram"): Monster {
  const found = state.entities.find(
    (entity) => entity.kind === EntityKind.MONSTER && entity.name === name,
  );
  if (!found) throw new Error(`${name} is missing`);
  return found as Monster;
}

function reasonFor(actor: Monster, goal: AgentGoal): string | undefined {
  return actor.agent?.lastDecision?.candidates.find(
    (candidate) => candidate.goal === goal,
  )?.reason;
}

const doing = (actor: Monster, goal: AgentGoal) => (): boolean =>
  actor.agent?.currentGoal === goal && actor.agent.activity?.underway === true;

/**
 * A hostile creature rooted to the spot. Mutants wander at random, and one that
 * strays out of earshot before a settler next looks around is no longer a threat.
 */
function spawnRootedMutant(state: GameState, x: number, y: number): Monster {
  const mutant = new MonsterEntity(x, y, MonsterType.MUTANT, 1);
  for (const axis of ["velocityX", "velocityY"] as const) {
    Object.defineProperty(mutant, axis, {
      configurable: true,
      enumerable: true,
      get: () => 0,
      set: () => {},
    });
  }
  state.entityManager.spawn(mutant);
  return mutant as Monster;
}

describe("a day in the settlement", () => {
  it("takes Bram through work, lunch, supper with Marda, and bed", () => {
    const world = worldAt(11.5);
    const bram = settler(world.state, "Bram");
    const marda = settler(world.state, "Marda");
    clearHerd(world.state);
    bram.needs!.food = marda.needs!.food = 55;
    const seen: string[] = [];
    let supperDistance = Infinity;
    run(world, 11_500, () => {
      const goal = bram.agent!.currentGoal;
      if (bram.agent!.activity?.underway && seen[seen.length - 1] !== goal) {
        seen.push(goal);
      }
      if (doing(bram, "socialize")()) {
        supperDistance = Math.hypot(
          bram.gridX - marda.gridX,
          bram.gridY - marda.gridY,
        );
      }
      return false;
    });
    expect(seen).toEqual(["work", "eat", "work", "eat", "socialize", "sleep"]);
    expect(supperDistance).toBeLessThanOrEqual(3);
    expect(isAsleep(bram)).toBe(true);
    expect([bram.gridX, bram.gridY]).toEqual([62, 60]);
    expect(
      world.state.relationships.get(bram.id, marda.id).affinity,
    ).toBeGreaterThan(0);
  }, 20_000);

  it("plays the same seeded timeline twice", () => {
    const timeline = (): unknown[] => {
      const world = worldAt(17.4);
      const log: unknown[] = [];
      run(world, 1500, () => {
        if (world.state.sim.nowTick % 25 === 0) {
          for (const name of ["Marda", "Bram"] as const) {
            const actor = settler(world.state, name);
            log.push([actor.worldX, actor.worldY, actor.agent, actor.needs]);
          }
        }
        return false;
      });
      return JSON.parse(JSON.stringify(log));
    };
    expect(timeline()).toEqual(timeline());
  });

  it("sleeps across midnight and wakes hungry but rested", () => {
    const world = worldAt(23.5);
    const bram = settler(world.state, "Bram");
    bram.needs!.energy = 15;
    expect(run(world, 400, () => isAsleep(bram))).toBe(true);
    run(world, 6700);
    const { day, hour } = getWorldTime(world.state);
    expect([day, Math.floor(hour)]).toEqual([1, 6]);
    expect(isAsleep(bram)).toBe(false);
    expect(bram.agent?.currentGoal).toBe("eat");
    expect(bram.needs!.energy).toBeGreaterThan(80);
  });

  it("picks up the current part of the day after its plane was frozen", () => {
    const world = worldAt(9);
    const bram = settler(world.state, "Bram");
    run(world, 40);
    bram.needs!.food = 5;
    setWorldTime(world.state.clock, 3, 23);
    run(world, 40);
    expect(bram.agent?.currentGoal).toBe("sleep");
    // Looked after themselves while unseen, without days of hunger or meals.
    expect(bram.needs!.food).toBeGreaterThan(50);
    expect(bram.needs!.food).toBeLessThanOrEqual(60);
  });
});

/** Keep a long walkthrough to the actors it is about. */
function clearHerd(state: GameState): void {
  state.entityManager.destroyWhere(
    (entity) =>
      entity.kind === EntityKind.MONSTER &&
      (entity as Monster).type === MonsterType.TRI_CORNE,
  );
}

describe("interruptions", () => {
  function repairing(seed?: number): World & { marda: Monster } {
    const world = worldAt(9, seed);
    const marda = settler(world.state, "Marda");
    for (const x of [18, 12]) {
      setStateTile(world.state, x, 57, TileType.FLOOR);
      applyWallDamageAt(world.state, x, 57, 9);
    }
    run(world, 200, () => marda.agent?.activity?.kind === "repair");
    expect(marda.agent?.activity?.kind).toBe("repair");
    return { ...world, marda };
  }

  it("runs from a hostile creature, then resumes the same repair", () => {
    const world = repairing();
    const { state, marda } = world;
    const { targetX, targetY } = marda.agent!.activity!;
    const mutant = spawnRootedMutant(state, marda.gridX, marda.gridY + 3);
    run(world, 10);
    expect(marda.agent?.currentGoal).toBe("flee");
    expect(reasonFor(marda, "flee")).toBe("hostile nearby");
    expect(marda.agent?.suspended?.activity).toMatchObject({
      kind: "repair",
      targetX,
      targetY,
    });

    // The interruption survives a save and a reload.
    const reloaded = new Game({ mode: "offline" });
    reloaded.deserialize(world.game.serialize());
    const later = hostWorld(reloaded);
    const restored = settler(later.state, "Marda");
    expect(restored.agent).toEqual(marda.agent);
    expect(restored.needs).toEqual(marda.needs);

    later.state.entityManager.destroy(mutant.id);
    run(later, 30, () => restored.agent?.currentGoal === "work");
    expect(restored.agent?.activity).toMatchObject({
      kind: "repair",
      targetX,
      targetY,
    });
    expect(reasonFor(restored, "work")).toContain("resuming");
  });

  it("waits through a conversation and then goes back to work", () => {
    const world = repairing();
    const { state, marda } = world;
    state.multiplayer.mode = "online"; // Conversation does not pause the world.
    const before = { ...marda.agent!.activity! };
    setPositionFromGrid(state.player, marda.gridX, marda.gridY + 1);
    expect(startConversation(state, state.player, marda)).toBe(true);
    run(world, 10);
    expect(marda.agent?.currentGoal).toBe("converse");
    expect([marda.velocityX, marda.velocityY]).toEqual([0, 0]);
    endConversation(state, state.player.id);
    run(world, 10);
    expect(marda.agent?.activity).toMatchObject({
      kind: "repair",
      targetX: before.targetX,
      targetY: before.targetY,
    });
  });

  it("puts danger ahead of conversation, and a request ahead of routine", () => {
    const world = worldAt(12.6);
    const { state } = world;
    state.multiplayer.mode = "online";
    const marda = settler(state, "Marda");
    marda.ownerId = state.player.id;
    run(world, 10);
    expect(marda.agent?.currentGoal).toBe("follow");
    setPositionFromGrid(state.player, marda.gridX, marda.gridY + 1);
    startConversation(state, state.player, marda);
    run(world, 10);
    expect(marda.agent?.currentGoal).toBe("converse");
    spawnRootedMutant(state, marda.gridX + 3, marda.gridY);
    run(world, 10);
    expect(marda.agent?.currentGoal).toBe("flee");
  });

  it("wakes for danger but not for someone else's greeting", () => {
    const world = worldAt(23);
    const { state } = world;
    const bram = settler(state, "Bram");
    run(world, 400, () => isAsleep(bram));
    resolveTalk(state, state.player, bram);
    const talk = state.eventQueue.find(
      (event) => event.type === EventType.NPC_TALK,
    );
    expect(JSON.stringify(talk)).toContain(
      ROUTINE_DEFS["settler.park-builder"].lines.groggy[0],
    );
    run(world, 10);
    expect(isAsleep(bram)).toBe(true);
    spawnRootedMutant(state, bram.gridX, bram.gridY + 1);
    run(world, 10);
    expect(bram.agent?.currentGoal).toBe("flee");
  });
});

describe("failed destinations", () => {
  it("uses another spot, waits longer after each failure, and stays fed", () => {
    const world = worldAt(11.9);
    const { state } = world;
    const bram = settler(state, "Bram");
    const [[tableX, tableY], [otherX, otherY]] =
      ROUTINE_DEFS["settler.park-builder"].stops.table;
    bram.needs!.food = 50;
    setPositionFromGrid(bram, 60, 64);
    // Wall the table in: still walkable itself, but no way to reach it.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) {
          setStateTile(state, tableX + dx, tableY + dy, TileType.WALL);
        }
      }
    }
    world.physics.rebuildAll(state);
    expect(run(world, 600, doing(bram, "eat"))).toBe(true);
    expect([bram.gridX, bram.gridY]).toEqual([otherX, otherY]);
    const failure = bram.agent?.blocked?.find(
      (entry) => entry.key === `eat:${tableX},${tableY}`,
    );
    expect(failure?.attempts).toBe(1);
  });

  it("beds down on the spot when every bed is out of reach", () => {
    const world = worldAt(23);
    const { state } = world;
    const bram = settler(state, "Bram");
    setPositionFromGrid(bram, 40, 58);
    for (const [x, y] of ROUTINE_DEFS["settler.park-builder"].stops.bed) {
      setStateTile(state, x, y, TileType.WALL);
    }
    world.physics.rebuildAll(state);
    expect(run(world, 100, () => isAsleep(bram))).toBe(true);
    expect([bram.gridX, bram.gridY]).toEqual([40, 58]);
  });
});

describe("looking out for each other", () => {
  function neighbours(): World & { marda: Monster; bram: Monster } {
    const world = worldAt(9);
    const marda = settler(world.state, "Marda");
    const bram = settler(world.state, "Bram");
    setPositionFromGrid(bram, marda.gridX + 6, marda.gridY + 1);
    world.physics.rebuildAll(world.state);
    marda.hp = 10;
    return { ...world, marda, bram };
  }

  it("patches up a hurt friend and is liked for it", () => {
    const world = neighbours();
    const { state, marda, bram } = world;
    expect(run(world, 200, doing(bram, "help"))).toBe(true);
    expect(reasonFor(bram, "help")).toBe("Marda is hurt");
    expect(run(world, 1000, () => bram.agent?.currentGoal !== "help")).toBe(
      true,
    );
    expect(marda.hp).toBeGreaterThanOrEqual(marda.hpMax * 0.9);
    expect(state.relationships.get(marda.id, bram.id).affinity).toBe(5);
  });

  it("keeps away while there is danger beside the friend", () => {
    const world = neighbours();
    const { state, marda, bram } = world;
    spawnRootedMutant(state, marda.gridX - 4, marda.gridY + 1);
    run(world, 5);
    expect(bram.agent?.currentGoal).not.toBe("help");
    expect(reasonFor(bram, "help")).toBe("too dangerous near Marda");
  });

  it("does not help someone it resents", () => {
    const world = neighbours();
    const { state, marda, bram } = world;
    state.relationships.adjust(bram.id, marda.id, { grievance: 60 });
    run(world, 5);
    expect(reasonFor(bram, "help")).toBe("on bad terms with Marda");
  });

  it("gives up when the friend leaves the plane", () => {
    const world = neighbours();
    const { state, marda, bram } = world;
    marda.hp = marda.hpMax;
    bram.hp = 10;
    expect(run(world, 40, () => marda.agent?.currentGoal === "help")).toBe(
      true,
    );
    state.entityManager.destroy(bram.id);
    run(world, 10);
    expect(marda.agent?.currentGoal).toBe("work");
  });
});

it("only names walkable stops in authored routines", () => {
  const { state } = worldAt(8);
  for (const [id, routine] of Object.entries(ROUTINE_DEFS)) {
    for (const [stop, cells] of Object.entries(routine.stops)) {
      for (const [x, y] of cells) {
        expect(state.tiles.passable(x, y), `${id} ${stop} ${x},${y}`).toBe(
          true,
        );
      }
    }
    const covered = routine.blocks.reduce(
      (hours, block) => hours + ((block.end - block.start + 24) % 24),
      0,
    );
    expect(covered).toBe(24);
  }
});
