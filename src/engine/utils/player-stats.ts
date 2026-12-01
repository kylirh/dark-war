/** Derived movement and protection stats shared by simulation and presentation. */
import { Player } from "../types";
import { rarityLevel } from "./equipment";

export const PLAYER_BASE_SPEED = 225;
const HELMET_ARMOR = [1, 2.5, 4];
const JACKET_ARMOR = [3, 7, 14];
const JACKET_BLAST_PROTECTION = [0, 0.18, 0.55];
const HELMET_SPEED_BONUS = [0.12, 0.18, 0.24];

/** Movement speed in world pixels per simulation second. Pass a tick to include temporary effects. */
export function playerSpeed(player: Player, tick: number = Infinity): number {
  const helmet = player.equipment?.helmet;
  const bonus = helmet ? HELMET_SPEED_BONUS[rarityLevel(helmet.rarity)] : 0;
  const slowScale = tick < (player.slowUntilTick ?? 0) ? 0.35 : 1;
  return PLAYER_BASE_SPEED * (1 + bonus) * slowScale;
}

/** Flat damage reduction against ordinary hits. */
export function playerArmor(player: Player): number {
  const { armor, helmet } = player.equipment ?? {};
  return (
    (player.armor ?? 0) +
    (armor ? JACKET_ARMOR[rarityLevel(armor.rarity)] : 0) +
    (helmet ? HELMET_ARMOR[rarityLevel(helmet.rarity)] : 0)
  );
}

/** Fraction of blast damage absorbed by the worn jacket. */
export function playerBlastProtection(player: Player): number {
  const jacket = player.equipment?.armor;
  return jacket ? JACKET_BLAST_PROTECTION[rarityLevel(jacket.rarity)] : 0;
}
