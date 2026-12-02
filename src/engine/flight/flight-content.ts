/** Stable gameplay definitions for flight hulls and navigable locations. */

export type HullId =
  | "retrowflex"
  | "vezrik"
  | "dromvok"
  | "tarkoz"
  | "avarren"
  | "vyssaro";

export interface HullDefinition {
  readonly name: string;
  readonly role: string;
  readonly ability: string;
  readonly speed: number;
  readonly thrust: number;
  readonly turn: number;
  readonly shield: number;
  readonly armor: number;
  readonly cargo: number;
  readonly color: number;
  readonly accent: number;
}

export const HULL_PRICE = 100;

export const HULLS: Readonly<Record<HullId, HullDefinition>> = {
  retrowflex: {
    name: "Retrowflex",
    role: "Balanced fighter",
    ability: "Shield brace",
    speed: 200,
    thrust: 180,
    turn: 3.2,
    shield: 70,
    armor: 70,
    cargo: 10,
    color: 0xadc2d1,
    accent: 0xea6857,
  },
  vezrik: {
    name: "Vezrik",
    role: "Stealth scout",
    ability: "Cloak",
    speed: 220,
    thrust: 194,
    turn: 3.84,
    shield: 45,
    armor: 50,
    cargo: 6,
    color: 0x61956a,
    accent: 0xd0d580,
  },
  dromvok: {
    name: "Dromvok",
    role: "Heavy salvage hauler",
    ability: "Ordnance bay",
    speed: 152,
    thrust: 124,
    turn: 2.3,
    shield: 85,
    armor: 100,
    cargo: 18,
    color: 0x7a8caf,
    accent: 0xffb063,
  },
  tarkoz: {
    name: "Tarkoz",
    role: "Twin-gun brawler",
    ability: "Linked burst",
    speed: 186,
    thrust: 160,
    turn: 3,
    shield: 70,
    armor: 80,
    cargo: 8,
    color: 0xc16b57,
    accent: 0xf6db9d,
  },
  avarren: {
    name: "Avarren",
    role: "Adaptable courier",
    ability: "Vector brake",
    speed: 210,
    thrust: 184,
    turn: 4.1,
    shield: 55,
    armor: 60,
    cargo: 12,
    color: 0xaabac9,
    accent: 0x5fd2c8,
  },
  vyssaro: {
    name: "Vyssaro",
    role: "Fast interceptor",
    ability: "Afterburner",
    speed: 230,
    thrust: 212,
    turn: 2.62,
    shield: 55,
    armor: 65,
    cargo: 7,
    color: 0x7186ac,
    accent: 0xffb453,
  },
};
