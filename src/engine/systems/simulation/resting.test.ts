import { beforeEach, describe, expect, it } from "vitest";
import { Game } from "../../core/game";
import { MonsterEntity } from "../../entities/monster-entity";
import {
  CommandType,
  EventType,
  GameState,
  MonsterType,
  TileType,
} from "../../types";
import { RNG } from "../../utils/rng";
import { enqueueCommand } from "./commands";
import { processEventQueue } from "./events";
import {
  areAllLivingPlayersResting,
  hasRestThreat,
  pushEvent,
} from "./sim-helpers";
import {
  REST_DAMAGE_MULTIPLIER,
  REST_HEAL_INTERVAL_TICKS,
  REST_TIME_SCALE,
} from "./constants";
import { stepSimulationTick } from "./tick";
import { clearMonsters } from "./test-utils";

function emptyGame(mode: "offline" | "online" = "offline"): Game {
  const game = new Game({ mode });
  game.reset(1);
  clearMonsters(game);
  return game;
}

function wait(game: Game): void {
  const state = game.getState();
  enqueueCommand(state, {
    tick: state.sim.nowTick,
    actorId: state.player.id,
    type: CommandType.WAIT,
    data: { type: "WAIT" },
    priority: 0,
    source: "PLAYER",
  });
  stepSimulationTick(state);
}

function enqueueMoveSouth(state: GameState, actorId: string): void {
  enqueueCommand(state, {
    tick: state.sim.nowTick,
    actorId,
    type: CommandType.MOVE,
    data: { type: "MOVE", dx: 0, dy: 1 },
    priority: 0,
    source: "PLAYER",
  });
}

describe("player resting", () => {
  beforeEach(() => RNG.reseed(1234));

  it("starts through WAIT, stops movement, and rejects full-health rest", () => {
    const game = emptyGame();
    const state = game.getState();
    const player = state.player;

    player.hp = player.hpMax - 1;
    player.hasCTDM = true;
    player.ctdmEnabled = true;
    player.velocityX = 100;
    player.velocityY = -50;
    wait(game);

    expect(player.resting).toBe(true);
    expect(player.velocityX).toBe(0);
    expect(player.velocityY).toBe(0);
    expect(state.sim.targetTimeScale).toBeGreaterThan(1);

    wait(game);
    expect(player.resting).toBe(false);

    player.hp = player.hpMax;
    wait(game);
    expect(player.resting).toBe(false);
    expect(state.pendingAlerts.at(-1)?.message).toBe(
      "You are already fully healed.",
    );
  });

  it("uses the viewing-distance radius rule to block nearby enemies", () => {
    const game = emptyGame();
    const state = game.getState();
    const player = state.player;
    player.hp = player.hpMax - 1;

    const nearby = new MonsterEntity(
      player.gridX + 2,
      player.gridY,
      MonsterType.MUTANT,
      1,
    );
    state.entityManager.spawn(nearby);
    expect(hasRestThreat(state, player)).toBe(true);

    wait(game);
    expect(player.resting).toBe(false);
    expect(state.pendingAlerts.at(-1)?.message).toBe(
      "You cannot rest while an enemy is nearby.",
    );

    nearby.worldX = player.worldX + player.sight * 32 * 2;
    nearby.worldY = player.worldY;
    expect(hasRestThreat(state, player)).toBe(false);
  });

  it.each(["offline", "online"] as const)(
    "heals beside a neutral utility bot, a friendly dog, and a won-over Snagglepuss in %s play",
    (mode) => {
      const game = emptyGame(mode);
      const state = game.getState();
      const { player } = state;
      player.hp = player.hpMax - 1;
      const dog = new MonsterEntity(
        player.gridX,
        player.gridY + 1,
        MonsterType.WILD_DOG,
        1,
      );
      dog.friendly = true;
      dog.ownerId = player.id;
      state.entityManager.spawn(dog);
      state.entityManager.spawn(
        new MonsterEntity(
          player.gridX + 1,
          player.gridY,
          MonsterType.UTILITY_BOT,
          1,
        ),
      );
      const snagg = state.entityManager.spawn(
        new MonsterEntity(
          player.gridX - 1,
          player.gridY,
          MonsterType.SNAGGLEPUSS,
          1,
        ),
      );
      state.relationships.adjust(player.id, snagg.id, { affinity: 70 });

      wait(game);
      expect(player.resting).toBe(true);
      for (let i = 0; i < REST_HEAL_INTERVAL_TICKS; i++)
        stepSimulationTick(state);
      expect(player.hp).toBe(player.hpMax);
    },
  );

  it("still treats a utility bot retaliating against this player as a threat", () => {
    const game = emptyGame();
    const state = game.getState();
    const { player } = state;
    const bot = state.entityManager.spawn(
      new MonsterEntity(
        player.gridX + 1,
        player.gridY,
        MonsterType.UTILITY_BOT,
        1,
      ),
    );
    bot.alertLevel = 50;
    bot.lastAttackerId = "different-actor";
    expect(hasRestThreat(state, player)).toBe(false);
    bot.lastAttackerId = player.id;
    expect(hasRestThreat(state, player)).toBe(true);
  });

  it("heals over simulated time and wakes at full health", () => {
    const game = emptyGame();
    const state = game.getState();
    state.player.hp = state.player.hpMax - 2;
    wait(game);
    // Reproduce the accelerated frame state used by the client while resting.
    state.sim.timeScale = REST_TIME_SCALE;

    for (let i = 0; i < REST_HEAL_INTERVAL_TICKS * 2 + 2; i++) {
      stepSimulationTick(state);
    }

    expect(state.player.hp).toBe(state.player.hpMax);
    expect(state.player.resting).toBe(false);
    expect(state.sim.timeScale).toBe(0.85);
    expect(state.sim.targetTimeScale).toBe(0.85);
  });

  it("does not heal before the slower rest interval elapses", () => {
    const game = emptyGame();
    const state = game.getState();
    state.player.hp = state.player.hpMax - 1;
    wait(game);

    for (let i = 0; i < REST_HEAL_INTERVAL_TICKS - 1; i++) {
      stepSimulationTick(state);
    }

    expect(state.player.hp).toBe(state.player.hpMax - 1);
    expect(state.player.resting).toBe(true);

    stepSimulationTick(state);
    expect(state.player.hp).toBe(state.player.hpMax);
    expect(state.player.resting).toBe(false);
  });

  it("wakes on damage and applies the resting damage multiplier", () => {
    const game = emptyGame();
    const state = game.getState();
    state.player.hp = 10;
    const attacker = new MonsterEntity(
      state.player.gridX + 20,
      state.player.gridY,
      MonsterType.MUTANT,
      1,
    );
    state.entityManager.spawn(attacker);
    wait(game);
    expect(state.player.resting).toBe(true);
    state.sim.timeScale = REST_TIME_SCALE;
    state.sim.targetTimeScale = REST_TIME_SCALE;

    // The enemy approaches after rest begins.
    attacker.worldX = state.player.worldX + 16;
    attacker.worldY = state.player.worldY;

    pushEvent(state, {
      type: EventType.DAMAGE,
      data: {
        type: "DAMAGE",
        targetId: state.player.id,
        amount: 2,
        sourceId: attacker.id,
      },
    });
    processEventQueue(state);

    expect(state.player.hp).toBe(10 - 2 * REST_DAMAGE_MULTIPLIER);
    expect(state.player.resting).toBe(false);
    expect(state.sim.timeScale).toBe(0.85);
    expect(state.sim.targetTimeScale).toBe(0.85);
  });

  // `docs/HEALTH-AND-REST.md` names exactly two things that end a rest: "any
  // damage or wake command interrupts it". Both are covered above. The third
  // half of that contract was not: every *other* player command is discarded
  // by the guard at `commands.ts:229` and the rest continues, accelerated and
  // on schedule. Thirteen pull requests have proposed inverting it (#321,
  // #325, #328, #335, #344, #346, #350, #353, #354, #357, #360, #361, #366),
  // each reporting a green suite truthfully, because nothing here contradicted
  // them.
  //
  // Facing is the observable, not velocity: `processRestingPlayers` zeroes a
  // resting player's velocity every tick right after commands resolve, so
  // `velocityX === 0` holds whether or not the MOVE was discarded and proves
  // nothing. A resolved MOVE also sets `facingAngle`, and no part of the rest
  // path touches it.
  it("discards a non-wait command without interrupting the rest", () => {
    const game = emptyGame();
    const state = game.getState();
    const player = state.player;
    // Guarantee the step south is viable regardless of the generated layout.
    state.tiles.setTile(player.gridX, player.gridY + 1, TileType.FLOOR);
    player.facingAngle = 0;

    player.hp = player.hpMax - 1;
    wait(game);
    expect(player.resting).toBe(true);

    const healTick = player.restNextHealTick;
    enqueueMoveSouth(state, player.id);
    stepSimulationTick(state);

    // The command never resolved: a resolved MOVE would have turned the player
    // to face south.
    expect(player.facingAngle).toBe(0);
    // The rest is untouched — still resting, still on the same heal schedule,
    // and still accelerated, so the rest scale neither leaks nor collapses.
    expect(player.resting).toBe(true);
    expect(player.restNextHealTick).toBe(healTick);
    expect(state.sim.targetTimeScale).toBe(REST_TIME_SCALE);

    // Not vacuous: the identical command turns the player once the wake
    // command has ended the rest, so the guard is the only reason it was
    // discarded above.
    wait(game);
    expect(player.resting).toBe(false);
    enqueueMoveSouth(state, player.id);
    stepSimulationTick(state);
    expect(player.facingAngle).toBeCloseTo(Math.PI / 2, 1);
  });

  it("preserves resting state through save/load", () => {
    const game = emptyGame();
    game.getState().player.hp = 10;
    wait(game);
    const serialized = game.serialize();

    const restored = new Game({ mode: "offline" });
    restored.deserialize(serialized);

    expect(restored.getState().player.resting).toBe(true);
    expect(restored.getState().player.restNextHealTick).toBe(
      game.getState().player.restNextHealTick,
    );
  });

  it("accelerates only when all living players on an online plane rest", () => {
    const game = emptyGame("online");
    const state = game.getState();
    const first = state.player;
    const second = game.addNetworkPlayer("player-2");
    first.hp = first.hpMax - 1;
    second.hp = second.hpMax - 1;
    first.resting = true;

    expect(areAllLivingPlayersResting(state)).toBe(false);
    second.resting = true;
    expect(areAllLivingPlayersResting(state)).toBe(true);

    game.removeNetworkPlayer(second.id);
    expect(areAllLivingPlayersResting(state)).toBe(true);
  });
});
