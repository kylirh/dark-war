/** What each creature sounds like when it notices a player and when it dies. */

import { MonsterType } from "../types";
import { SoundEffect } from "./sound-effects";

interface CreatureVoice {
  /** Omitted for creatures that already announce themselves another way. */
  alert?: SoundEffect;
  death: SoundEffect;
}

export const CREATURE_VOICES: Record<MonsterType, CreatureVoice> = {
  [MonsterType.MUTANT]: {
    alert: SoundEffect.MUTANT_ALERT,
    death: SoundEffect.MUTANT_DEATH,
  },
  [MonsterType.RAT]: {
    alert: SoundEffect.RAT_ALERT,
    death: SoundEffect.RAT_DEATH,
  },
  [MonsterType.SKULKER]: {
    alert: SoundEffect.SKULKER_ALERT,
    death: SoundEffect.SKULKER_DEATH,
  },
  [MonsterType.UTILITY_BOT]: { death: SoundEffect.ROBOT_DEATH },
  [MonsterType.GIANT_SPIDER]: { death: SoundEffect.SPIDER_DEATH },
  [MonsterType.WILD_DOG]: { death: SoundEffect.DOG_WIMPER },
  [MonsterType.ICKY_LUMP]: { death: SoundEffect.SPLAT },
  [MonsterType.SNAGGLEPUSS]: { death: SoundEffect.CRITTER_DEATH },
  [MonsterType.FLUTTERBANG]: { death: SoundEffect.CRITTER_DEATH },
  [MonsterType.MOPPET]: {
    alert: SoundEffect.MOPPET_ALERT,
    death: SoundEffect.CRITTER_DEATH,
  },
  [MonsterType.CYBERCOP]: {
    alert: SoundEffect.ROBOT_ALERT,
    death: SoundEffect.ROBOT_DEATH,
  },
  [MonsterType.ZYTH]: {
    alert: SoundEffect.ALIEN_ALERT,
    death: SoundEffect.ALIEN_DEATH,
  },
  [MonsterType.TRI_CORNE]: {
    alert: SoundEffect.BEAST_ALERT,
    death: SoundEffect.BEAST_DEATH,
  },
  [MonsterType.TENTACULAR_HORROR]: {
    alert: SoundEffect.HORROR_ALERT,
    death: SoundEffect.HORROR_DEATH,
  },
  [MonsterType.TERRORIST_COLLABORATOR]: {
    alert: SoundEffect.RAIDER_ALERT,
    death: SoundEffect.MONSTER_DEATH,
  },
  [MonsterType.DREADNAUGHT]: { death: SoundEffect.ROBOT_DEATH },
  [MonsterType.WORKSHOP_BUILDER]: { death: SoundEffect.MONSTER_DEATH },
};
