/** Recipes available at the Park Workshop's shared crafting bench. */

import { ItemType, Rarity, RARITIES } from "../types";
import { GEAR_TYPES, rarityName } from "../utils/equipment";
import { itemName } from "./item-defs";
import {
  UPGRADEABLE_WEAPONS,
  WEAPON_UPGRADE_DETAILS,
  isUpgradeableWeapon,
} from "./weapon-upgrades";

export interface RecipeStack {
  readonly type: ItemType;
  readonly count: number;
  readonly rarity?: Rarity;
}

export interface CraftingRecipe {
  readonly id: string;
  readonly ingredients: readonly RecipeStack[];
  readonly output: RecipeStack;
  readonly description: string;
  readonly requiresGear?: ItemType;
}

export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  {
    id: "garden-chowder",
    ingredients: [
      { type: ItemType.CORN, count: 1 },
      { type: ItemType.POTATO, count: 1 },
    ],
    output: { type: ItemType.GARDEN_CHOWDER, count: 1 },
    description: "A warm bowl for the road. Restores up to 14 HP.",
  },
  {
    id: "stone-edging",
    ingredients: [{ type: ItemType.ROCK, count: 2 }],
    output: { type: ItemType.WALL_BLOCK, count: 1 },
    description: "Press loose stone into a block for the Matter Manipulator.",
  },
  {
    id: "scavenged-lantern",
    ingredients: [
      { type: ItemType.METAL_SCRAPS, count: 1 },
      { type: ItemType.ROCK, count: 1 },
    ],
    output: { type: ItemType.LIGHT_FIXTURE, count: 1 },
    description: "Build a warm streetlight from scrap and a sturdy stone base.",
  },
  {
    id: "reclaimed-cell",
    ingredients: [{ type: ItemType.METAL_SCRAPS, count: 2 }],
    output: { type: ItemType.POWERCELL, count: 1 },
    description: "Reclaim a full recharge for laser equipment.",
  },
  {
    id: "macrometal-jacket",
    ingredients: [{ type: ItemType.METAL_SCRAPS, count: 2 }],
    output: { type: ItemType.MACROMETAL_JACKET, count: 1, rarity: "common" },
    description: "Make body armor from reclaimed metal.",
  },
  {
    id: "tri-corne-hat",
    ingredients: [
      { type: ItemType.METAL_SCRAPS, count: 1 },
      { type: ItemType.ROCK, count: 1 },
    ],
    output: { type: ItemType.TRI_CORNE_HAT, count: 1, rarity: "common" },
    description: "Shape salvaged metal into a crooked, horned helmet.",
  },
  ...UPGRADEABLE_WEAPONS.map(
    (type): CraftingRecipe => ({
      id: `rebuild-${type}`,
      ingredients: [{ type: ItemType.METAL_SCRAPS, count: 2 }],
      output: { type, count: 1, rarity: "common" },
      description: "Make a Common copy of a weapon you already carry.",
      requiresGear: type,
    }),
  ),
  ...[...GEAR_TYPES, ...UPGRADEABLE_WEAPONS].flatMap((type) =>
    RARITIES.slice(1).map((rarity, index) => ({
      id: `${type}-${rarity}`,
      ingredients: [{ type, count: 2, rarity: RARITIES[index] }],
      output: { type, count: 1, rarity },
      description: isUpgradeableWeapon(type)
        ? WEAPON_UPGRADE_DETAILS[type][index]
        : `Combine two ${rarityName(RARITIES[index])} pieces into one ${rarityName(rarity)} piece.`,
    })),
  ),
];

export function recipeItemName({ type, rarity }: RecipeStack): string {
  return rarity ? `${rarityName(rarity)} ${itemName(type)}` : itemName(type);
}

/** Look up a recipe ID from input without accepting prices or outputs from it. */
export function findCraftingRecipe(id: string): CraftingRecipe | undefined {
  return CRAFTING_RECIPES.find((recipe) => recipe.id === id);
}
