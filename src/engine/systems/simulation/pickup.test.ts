import { transferEquipment } from "../../utils/equipment";
import { playerArmor } from "../../utils/player-stats";
import { describe, it, expect, beforeEach } from "vitest";
import { Game } from "../../core/game";
import { ItemEntity } from "../../entities/item-entity";
import { EntityKind, ItemType, EventType, type Player } from "../../types";
import { RNG } from "../../utils/rng";
import { enqueueCommand } from "./commands";
import { processEventQueue } from "./events";
import { pushEvent } from "./sim-helpers";
import { stepSimulationTick } from "./tick";
import { CommandType } from "../../types";
import { SoundEffect } from "../../content/sound-effects";

function pickUp(game: Game, type: ItemType, amount?: number) {
  const state = game.getState();
  state.pendingAlerts.length = 0;
  const player = state.player;
  const item = new ItemEntity(player.gridX, player.gridY, type, amount);
  item.worldX = player.worldX;
  item.worldY = player.worldY;
  state.entityManager.spawn(item);
  enqueueCommand(state, {
    tick: state.sim.nowTick,
    actorId: player.id,
    type: CommandType.PICKUP,
    data: { type: "PICKUP" } as never,
    priority: 0,
    source: "PLAYER",
  });
  stepSimulationTick(state);
  return { state, player, itemId: item.id };
}

describe("picking up new items lands them in the inventory", () => {
  beforeEach(() => RNG.reseed(42));

  it("adds a bone to an inventory slot with a count", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const storyBefore = game.getState().story.slice();
    const { player, itemId, state } = pickUp(game, ItemType.BONE);

    expect(state.entities.some((e) => e.id === itemId)).toBe(false); // consumed
    expect(player.inventorySlots.some((s) => s.type === ItemType.BONE)).toBe(
      true,
    );
    expect(player.itemCounts[ItemType.BONE]).toBe(1);
    expect(state.pendingSounds).toEqual([]);
    expect(state.story).toEqual(storyBefore);
    expect(state.pendingAlerts).toEqual([]);
  });

  it("adds a panic button to the inventory", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const { player } = pickUp(game, ItemType.PANIC_BUTTON);
    expect(
      player.inventorySlots.some((s) => s.type === ItemType.PANIC_BUTTON),
    ).toBe(true);
  });

  it("picks up a medkit into its capped emergency inventory slot", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const { player, state, itemId } = pickUp(game, ItemType.MEDKIT);

    expect(player.itemCounts[ItemType.MEDKIT]).toBe(1);
    expect(
      player.inventorySlots.filter((slot) => slot.type === ItemType.MEDKIT),
    ).toHaveLength(1);
    expect(state.entities.some((entity) => entity.id === itemId)).toBe(false);
  });

  it("leaves a medkit on the ground when the carry limit is reached", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const player = game.getState().player;
    player.itemCounts[ItemType.MEDKIT] = 2;
    player.inventorySlots[0] = { type: ItemType.MEDKIT };
    player.inventorySlots[1] = { type: ItemType.MEDKIT };

    const { state, itemId } = pickUp(game, ItemType.MEDKIT);

    expect(player.itemCounts[ItemType.MEDKIT]).toBe(2);
    expect(state.entities.some((entity) => entity.id === itemId)).toBe(true);
    expect(state.pendingAlerts).toEqual([]);
  });

  it("respects a full inventory when picking up a medkit", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const player = game.getState().player;
    player.inventorySlots.forEach((slot) => (slot.type = ItemType.PISTOL));

    const { state, itemId } = pickUp(game, ItemType.MEDKIT);

    expect(state.entities.some((entity) => entity.id === itemId)).toBe(true);
    expect(player.itemCounts[ItemType.MEDKIT] ?? 0).toBe(0);
    expect(state.pendingAlerts).toEqual([]);
  });

  it("leaves a tossed stack that credits unconditionally on the ground when the inventory is full", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    const { player } = state;
    // Reachable: toss the stack, let something else take the freed slot, then
    // try to pick the pile back up.
    player.inventorySlots = player.inventorySlots.map(() => ({
      type: ItemType.BONE,
    }));
    player.grenades = 0;
    player.ammoReserve = 0;

    // AMMO and GRENADE credit their flat counter and ignore the
    // addToInventory() result, unlike MEDKIT and POWERCELL which gate
    // themselves. Magnetic pickup skips manualPickup items, so
    // resolvePickupCommand's canAddToInventory check is the only thing keeping
    // an explicit pickup from banking the count and destroying the pile with
    // no slot to show or select it from.
    const tossed = [ItemType.GRENADE, ItemType.AMMO].map((type) => {
      const item = new ItemEntity(player.gridX, player.gridY, type, 3);
      item.worldX = player.worldX;
      item.worldY = player.worldY;
      item.manualPickup = true;
      state.entityManager.spawn(item);
      return item;
    });

    enqueueCommand(state, {
      tick: state.sim.nowTick,
      actorId: player.id,
      type: CommandType.PICKUP,
      data: { type: "PICKUP" } as never,
      priority: 0,
      source: "PLAYER",
    });
    stepSimulationTick(state);

    for (const item of tossed) {
      expect(state.entityManager.getById(item.id)).toBe(item);
    }
    expect(player.grenades).toBe(0);
    expect(player.ammoReserve).toBe(0);
  });

  it("bypasses a full inventory when picking up a powercell", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const player = game.getState().player;
    player.inventorySlots.forEach((slot) => (slot.type = ItemType.PISTOL));

    const { state, itemId } = pickUp(game, ItemType.POWERCELL);

    expect(state.entities.some((entity) => entity.id === itemId)).toBe(false);
    expect(player.itemCounts[ItemType.POWERCELL]).toBe(1);
    expect(state.pendingAlerts).toEqual([]);
  });

  it("stacks coins by count", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    pickUp(game, ItemType.COIN, 5);
    const { player, state } = pickUp(game, ItemType.COIN, 3);
    expect(player.itemCounts[ItemType.COIN]).toBe(8);
    expect(
      state.pendingSounds.some(
        (sound) =>
          sound.effect === SoundEffect.COINS_1 ||
          sound.effect === SoundEffect.COINS_2 ||
          sound.effect === SoundEffect.COINS_3 ||
          sound.effect === SoundEffect.COINS_4,
      ),
    ).toBe(true);
  });

  it("stores a found weapon without changing the selected slot", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const before = game.getState().player;
    const selectedBefore = before.selectedBarSlot;
    const weaponBefore = before.weapon;
    const { player } = pickUp(game, ItemType.LASER_PISTOL);
    expect(player.selectedBarSlot).toBe(selectedBefore);
    expect(player.weapon).toBe(weaponBefore);
    expect(player.laserCharge).toBe(Math.floor(player.laserChargeMax * 0.5));
  });

  it("credits a found keycard with a full inventory but leaves a tossed one on the ground", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    const { player } = state;
    // Every slot taken, none of them a keycard, so addToInventory must fail.
    player.inventorySlots = player.inventorySlots.map(() => ({
      type: ItemType.BONE,
    }));
    player.keys = 0;

    // A keycard found in the world is progression, not loot: it still counts
    // even with nowhere to show it. Magnetic pickup has no inventory check, so
    // the `item.manualPickup` half of the KEYCARD guard in events.ts is what
    // keeps `player.keys` from being skipped here.
    const { itemId } = pickUp(game, ItemType.KEYCARD);
    expect(player.keys).toBe(1);
    expect(state.entities.some((e) => e.id === itemId)).toBe(false);

    // One the player deliberately tossed stays recoverable instead. Magnetic
    // pickup skips manualPickup items, and the explicit PICKUP command is held
    // off by two redundant guards — resolvePickupCommand's canAddToInventory
    // check and the same KEYCARD clause above — so this pins the behavior
    // rather than either guard.
    const tossed = new ItemEntity(player.gridX, player.gridY, ItemType.KEYCARD);
    tossed.worldX = player.worldX;
    tossed.worldY = player.worldY;
    tossed.manualPickup = true;
    state.entityManager.spawn(tossed);
    enqueueCommand(state, {
      tick: state.sim.nowTick,
      actorId: player.id,
      type: CommandType.PICKUP,
      data: { type: "PICKUP", itemId: tossed.id },
      priority: 0,
      source: "PLAYER",
    });
    stepSimulationTick(state);

    expect(state.entityManager.getById(tossed.id)).toBe(tossed);
    expect(player.keys).toBe(1);
  });

  it("keeps ordinary item pickups silent while preserving core-device messages", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const storyBefore = game.getState().story.slice();

    const { state } = pickUp(game, ItemType.KEYCARD);
    expect(state.story).toEqual(storyBefore);
    expect(state.pendingAlerts).toEqual([]);

    pickUp(game, ItemType.CTDM);
    expect(state.story).toContain(
      "CTDM installed. Danger now triggers time dilation.",
    );
    expect(state.pendingAlerts.at(-1)?.message).toBe(state.story[0]);

    pickUp(game, ItemType.MATTER_MANIPULATOR);
    expect(state.story).toContain(
      "Matter Manipulator acquired. Press F to mine and place walls.",
    );
  });

  it("does not place a new weapon into the selected empty slot", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const player = game.getState().player;
    player.selectedBarSlot = 0;
    player.inventorySlots[0] = { type: null };

    pickUp(game, ItemType.PICKAXE);

    expect(player.selectedBarSlot).toBe(0);
    expect(player.inventorySlots[0].type).toBeNull();
    expect(
      player.inventorySlots.some((slot) => slot.type === ItemType.PICKAXE),
    ).toBe(true);
  });

  it("leaves a weapon on the ground when only the selected slot is empty", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const player = game.getState().player;
    player.selectedBarSlot = 0;
    player.inventorySlots.forEach((slot) => {
      slot.type = ItemType.MEDKIT;
    });
    player.inventorySlots[0].type = null;

    const { itemId, state } = pickUp(game, ItemType.PICKAXE);

    expect(player.inventorySlots[0].type).toBeNull();
    expect(
      player.inventorySlots.some((slot) => slot.type === ItemType.PICKAXE),
    ).toBe(false);
    expect(state.entities.some((entity) => entity.id === itemId)).toBe(true);
  });

  it("a macrometal jacket reduces damage once equipped", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const { player, state } = pickUp(game, ItemType.MACROMETAL_JACKET);
    expect(playerArmor(player)).toBe(0);
    const index = player.inventorySlots.findIndex(
      (slot) => slot.type === ItemType.MACROMETAL_JACKET,
    );
    expect(transferEquipment(player, "armor", index)).toBe(true);
    expect(playerArmor(player)).toBe(3);

    const hpBefore = player.hp;
    pushEvent(state, {
      type: EventType.DAMAGE,
      data: { type: "DAMAGE", targetId: player.id, amount: 5 },
    });
    processEventQueue(state);

    const taken = hpBefore - player.hp;
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThan(5); // armor softened the blow
    expect(state.pendingAlerts).toEqual([]);
  });

  it("explosion damage bypasses common armor", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const { player, state } = pickUp(game, ItemType.MACROMETAL_JACKET);
    expect(playerArmor(player)).toBe(0);
    const index = player.inventorySlots.findIndex(
      (slot) => slot.type === ItemType.MACROMETAL_JACKET,
    );
    expect(transferEquipment(player, "armor", index)).toBe(true);
    expect(playerArmor(player)).toBe(3);

    const hpBefore = player.hp;
    pushEvent(state, {
      type: EventType.DAMAGE,
      data: {
        type: "DAMAGE",
        targetId: player.id,
        amount: 5,
        fromExplosion: true,
      },
    });
    processEventQueue(state);

    const taken = hpBefore - player.hp;
    expect(taken).toBe(5); // armor bypassed
  });
  it("reduces blast damage by 55% in the legendary macrometal suit", () => {
    const game = new Game({ mode: "offline" });
    game.reset(1);
    const state = game.getState();
    const { player } = state;
    player.equipment = {
      armor: { type: ItemType.MACROMETAL_JACKET, rarity: "legendary" },
    };
    expect(playerArmor(player)).toBe(14);
    const hpBefore = player.hp;
    pushEvent(state, {
      type: EventType.DAMAGE,
      data: {
        type: "DAMAGE",
        targetId: player.id,
        amount: 10,
        fromExplosion: true,
      },
    });
    processEventQueue(state);
    expect(hpBefore - player.hp).toBeCloseTo(4.5);
  });
});

describe("two players reaching for the same medkit in one tick", () => {
  beforeEach(() => RNG.reseed(42));

  /** Two living players standing together with a single medkit at their feet. */
  function sharedMedkit() {
    const game = new Game({ mode: "online" });
    game.reset(1);
    const state = game.getState();
    // Level loot could land within walk-over range and add a second kit.
    state.entityManager.destroyWhere((e) => e.kind === EntityKind.ITEM);
    const ada = game.addNetworkPlayer("ada");
    const ben = game.addNetworkPlayer("ben");
    ben.worldX = ada.worldX;
    ben.worldY = ada.worldY;
    const medkit = new ItemEntity(ada.gridX, ada.gridY, ItemType.MEDKIT);
    medkit.worldX = ada.worldX;
    medkit.worldY = ada.worldY;
    // Walking over an item also collects it. Turn that off so only the two
    // commands compete for the kit.
    medkit.manualPickup = true;
    state.entityManager.spawn(medkit);
    return { state, players: { ada, ben }, medkit };
  }

  function grabInOrder(
    { state, medkit }: ReturnType<typeof sharedMedkit>,
    actorIds: readonly string[],
  ) {
    for (const actorId of actorIds) {
      enqueueCommand(state, {
        tick: state.sim.nowTick,
        actorId,
        type: CommandType.PICKUP,
        data: { type: "PICKUP", itemId: medkit.id },
        priority: 0,
        source: "PLAYER",
      });
    }
    stepSimulationTick(state);
  }

  const kits = (player: Player) => ({
    count: player.itemCounts[ItemType.MEDKIT] ?? 0,
    slots: player.inventorySlots.filter((s) => s.type === ItemType.MEDKIT)
      .length,
  });

  // Commands of equal priority resolve by actor id, not arrival order, so that
  // every run of a tick agrees. "ada" therefore always reaches the kit first.
  it.each([
    ["ada", "ben"],
    ["ben", "ada"],
  ])("awards exactly one kit when %s asks before %s", (...arrival) => {
    const scene = sharedMedkit();
    const { ada, ben } = scene.players;
    expect(ada.hp).toBeGreaterThan(0);
    expect(ben.hp).toBeGreaterThan(0);

    grabInOrder(scene, arrival);

    expect(kits(ada)).toEqual({ count: 1, slots: 1 });
    expect(kits(ben)).toEqual({ count: 0, slots: 0 });
    expect(scene.state.entityManager.getById(scene.medkit.id)).toBeUndefined();
  });

  it.each([
    ["ada", "ben"],
    ["ben", "ada"],
  ] as const)(
    "a carry limit on %s does not stop %s from taking it",
    (cappedId, eligibleId) => {
      const scene = sharedMedkit();
      const capped = scene.players[cappedId];
      capped.itemCounts[ItemType.MEDKIT] = 2;
      capped.inventorySlots[0] = { type: ItemType.MEDKIT };
      const cappedBefore = kits(capped);

      grabInOrder(scene, [cappedId, eligibleId]);

      expect(kits(capped)).toEqual(cappedBefore);
      expect(kits(scene.players[eligibleId])).toEqual({ count: 1, slots: 1 });
      expect(
        scene.state.entityManager.getById(scene.medkit.id),
      ).toBeUndefined();
    },
  );
});
