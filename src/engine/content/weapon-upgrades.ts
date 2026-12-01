/** Common, Epic and Legendary combat tuning for the workshop's weapon families. */
import { ItemType, Rarity, RARITIES, WeaponType } from "../types";

export const UPGRADEABLE_WEAPONS = [
  ItemType.PISTOL,
  ItemType.LASER_PISTOL,
  ItemType.GYROJET_SMG,
  ItemType.GYROJET_SHOTGUN,
  ItemType.BUTCHER_KNIFE,
  ItemType.MACRO_METAL_SWORD,
  ItemType.VIBRA_SWORD,
] as const;

/** Open-floor tiles per weapon drop for both dungeon generation paths. */
export const DUNGEON_WEAPON_DENSITIES: readonly (readonly [
  ItemType,
  number,
])[] = [
  [ItemType.PISTOL, 2000],
  [ItemType.LASER_PISTOL, 2600],
  [ItemType.GYROJET_SMG, 1600],
  [ItemType.GYROJET_SHOTGUN, 1800],
  [ItemType.MACRO_METAL_SWORD, 2000],
  [ItemType.VIBRA_SWORD, 2600],
];

type UpgradeableWeapon = (typeof UPGRADEABLE_WEAPONS)[number];
type Tiers<T> = readonly [T, T, T];

export function isUpgradeableWeapon(
  type: ItemType | null,
): type is UpgradeableWeapon {
  return UPGRADEABLE_WEAPONS.some((weapon) => weapon === type);
}

interface Shot {
  damage: number;
  speed: number;
  range: number;
  spread?: number;
  pellets?: number;
  ricochets?: number;
  laser?: boolean;
}

type Firearm =
  | WeaponType.PISTOL
  | WeaponType.SMG
  | WeaponType.SHOTGUN
  | WeaponType.LASER;

/** Sidearms favor accuracy, SMGs suppress, shotguns cover a cone, and lasers bank shots. */
const SHOTS: Record<Firearm, Tiers<Shot>> = {
  [WeaponType.PISTOL]: [
    { damage: 2, speed: 600, range: 640, ricochets: 1 },
    { damage: 3, speed: 830, range: 800, ricochets: 1 },
    { damage: 5, speed: 3000, range: 1000, laser: true, ricochets: 1 },
  ],
  [WeaponType.SMG]: [
    { damage: 2, speed: 640, range: 560, spread: 0.06 },
    { damage: 3, speed: 760, range: 650, spread: 0.04 },
    { damage: 4, speed: 900, range: 760, spread: 0.025, ricochets: 2 },
  ],
  [WeaponType.SHOTGUN]: [
    { damage: 2, speed: 560, range: 360, spread: 0.42, pellets: 6 },
    { damage: 2.5, speed: 640, range: 430, spread: 0.45, pellets: 7 },
    { damage: 3, speed: 740, range: 500, spread: 0.5, pellets: 8 },
  ],
  [WeaponType.LASER]: [
    { damage: 4, speed: 3600, range: 1536, laser: true, ricochets: 2 },
    { damage: 5, speed: 3900, range: 1664, laser: true, ricochets: 3 },
    { damage: 7, speed: 4200, range: 1920, laser: true, ricochets: 4 },
  ],
};

const BLADES = {
  [ItemType.BUTCHER_KNIFE]: [3, 4, 5.5],
  [ItemType.MACRO_METAL_SWORD]: [5, 6.5, 8],
  [ItemType.VIBRA_SWORD]: [7, 9, 12],
} satisfies Partial<Record<ItemType, Tiers<number>>>;

export function firingProfile(weapon: Firearm, rarity: Rarity): Shot {
  return SHOTS[weapon][RARITIES.indexOf(rarity)];
}

export function meleeProfile(
  type: ItemType | null,
  rarity: Rarity,
): { damage: number; reach: number } {
  if (type === ItemType.PICKAXE) return { damage: 1, reach: 48 };
  if (
    type !== ItemType.BUTCHER_KNIFE &&
    type !== ItemType.MACRO_METAL_SWORD &&
    type !== ItemType.VIBRA_SWORD
  ) {
    return { damage: 2, reach: 48 };
  }
  const tier = RARITIES.indexOf(rarity);
  return { damage: BLADES[type][tier], reach: 48 + tier * 6 };
}

export const WEAPON_UPGRADE_DETAILS: Record<
  UpgradeableWeapon,
  readonly [string, string]
> = {
  [ItemType.PISTOL]: [
    "Faster, harder-hitting gyrojets.",
    "Turns each gyrojet round into a fast, ricocheting laser pulse.",
  ],
  [ItemType.LASER_PISTOL]: [
    "Stronger beam with a third ricochet.",
    "Longer, heavier beam with up to four ricochets.",
  ],
  [ItemType.GYROJET_SMG]: [
    "More damage with tighter spread.",
    "Longer range, tighter spread and ricocheting rounds.",
  ],
  [ItemType.GYROJET_SHOTGUN]: [
    "Seven stronger pellets with more reach.",
    "Eight heavy pellets in a wider, longer cone.",
  ],
  [ItemType.BUTCHER_KNIFE]: [
    "A keener edge and longer reach.",
    "A reinforced chopper with a longer, harder strike.",
  ],
  [ItemType.MACRO_METAL_SWORD]: [
    "A sharper blade with longer reach.",
    "A heavy reinforced blade with extra reach and damage.",
  ],
  [ItemType.VIBRA_SWORD]: [
    "A stronger vibration and longer reach.",
    "A high-energy edge with the strongest melee hit.",
  ],
};
