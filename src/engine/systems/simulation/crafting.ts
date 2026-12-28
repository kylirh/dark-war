/** Validate and apply one atomic, host-owned bench transaction. */

import {
  CraftingRecipe,
  findCraftingRecipe,
  recipeItemName,
} from "../../content/crafting-recipes";
import { itemName } from "../../content/item-defs";
import { isRankedItem } from "../../utils/equipment";
import { SoundEffect } from "../../content/sound-effects";
import { queueWorldSound } from "../../utils/sound-cues";
import { GameState, ItemType, Player, Rarity } from "../../types";
import {
  addToInventory,
  consumeItem,
  getWeaponForSlot,
} from "../../utils/inventory";
import { emitPlayerAlert } from "../../utils/player-alerts";
import { findReadableSign } from "./signs";

type CraftingPlan =
  | { error: string }
  | {
      inventorySlots: Player["inventorySlots"];
      itemCounts: Player["itemCounts"];
    };

/** Return the counted supplies held in an actual inventory slot. */
export function craftingIngredientCount(
  player: Player,
  item: ItemType,
  rarity?: Rarity,
): number {
  if (isRankedItem(item)) {
    return player.inventorySlots.filter(
      (slot) =>
        slot.type === item &&
        (slot.rarity ?? "common") === (rarity ?? "common"),
    ).length;
  }
  return player.inventorySlots.some((slot) => slot.type === item)
    ? (player.itemCounts[item] ?? 0)
    : 0;
}

/** Plan on a copy so a rejected batch leaves both counts and slots untouched. */
export function planCrafting(
  player: Player,
  recipe: CraftingRecipe,
): CraftingPlan {
  const required = recipe.requiresGear;
  if (
    required &&
    !player.inventorySlots.some((slot) => slot.type === required) &&
    !Object.values(player.equipment ?? {}).some(
      (gear) => gear?.type === required,
    )
  ) {
    return { error: `Bring a ${itemName(required)} to copy.` };
  }
  const staged: Player = {
    ...player,
    inventorySlots: player.inventorySlots.map((slot) => ({ ...slot })),
    itemCounts: { ...player.itemCounts },
  };
  for (const ingredient of recipe.ingredients) {
    const { type, count, rarity } = ingredient;
    const missing = count - craftingIngredientCount(staged, type, rarity);
    if (missing > 0)
      return { error: `Need ${missing} more · ${recipeItemName(ingredient)}` };
    if (isRankedItem(type)) {
      let remaining = count;
      for (
        let index = 0;
        index < staged.inventorySlots.length && remaining > 0;
        index++
      ) {
        const slot = staged.inventorySlots[index];
        if (
          slot.type !== type ||
          (slot.rarity ?? "common") !== (rarity ?? "common")
        )
          continue;
        staged.inventorySlots[index] = { type: null };
        remaining--;
      }
    } else {
      consumeItem(staged, type, count);
    }
  }
  const { type, count, rarity } = recipe.output;
  if (!addToInventory(staged, type, -1, rarity))
    return { error: "Make room in your inventory." };
  if (!isRankedItem(type))
    staged.itemCounts[type] = (staged.itemCounts[type] ?? 0) + count;
  return {
    inventorySlots: staged.inventorySlots,
    itemCounts: staged.itemCounts,
  };
}

/** Craft once at the currently open, visible, adjacent bench. */
export function craftAtBench(
  state: GameState,
  player: Player,
  recipeId: string,
): boolean {
  const notify = (message: string): void => {
    emitPlayerAlert(state, message, { audiencePlayerIds: [player.id] });
  };
  const view = state.activeSignViews.get(player.id);
  const sign =
    view?.activity === "crafting"
      ? state.signs.find(({ id }) => id === view.id)
      : undefined;
  if (
    !sign ||
    findReadableSign(state, player, sign.x, sign.y)?.id !== sign.id
  ) {
    notify("Open the workshop bench from a neighboring tile to craft.");
    return false;
  }
  const recipe = findCraftingRecipe(recipeId);
  if (!recipe) {
    notify("That recipe is unavailable at the bench.");
    return false;
  }
  const plan = planCrafting(player, recipe);
  if ("error" in plan) {
    notify(plan.error);
    return false;
  }
  player.inventorySlots = plan.inventorySlots;
  player.itemCounts = plan.itemCounts;
  player.weapon = getWeaponForSlot(
    player.inventorySlots[player.selectedBarSlot],
  );
  queueWorldSound(state, SoundEffect.CRAFT_ITEM, player);
  notify(`Made ${recipe.output.count} × ${recipeItemName(recipe.output)}.`);
  return true;
}
