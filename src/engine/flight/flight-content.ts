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

/** Shared semantic docking points. */
export const FLIGHT_DOCKS = {
  baddlar: {
    id: "baddlar",
    name: "Baddlar",
    x: 3600,
    y: 7400,
    radius: 75,
    address: { spaceId: "baddlar-spaceport", planeId: "terminal" },
  },
  jenivice: {
    id: "jenivice",
    name: "Jenivice",
    x: 11400,
    y: 4000,
    radius: 75,
    address: { spaceId: "jenivice", planeId: "surface" },
  },
  xennon: {
    id: "xennon",
    name: "Xennon",
    x: 5100,
    y: 8100,
    radius: 72,
    address: { spaceId: "xennon", planeId: "surface" },
  },
  lantern: {
    id: "lantern",
    name: "Lantern Relay",
    x: 7400,
    y: 5700,
    radius: 62,
    address: { spaceId: "lantern-relay", planeId: "concourse" },
  },
  switchyard: {
    id: "switchyard",
    name: "Switchyard",
    x: 6400,
    y: 7900,
    radius: 62,
    address: { spaceId: "switchyard", planeId: "concourse" },
  },
} as const;

export type FlightDockId = keyof typeof FLIGHT_DOCKS;
export type FlightDock = (typeof FLIGHT_DOCKS)[FlightDockId];
export const OPEN_DOCKS: readonly FlightDockId[] = [
  "baddlar",
  "lantern",
  "jenivice",
  "xennon",
  "switchyard",
];

export function isOpenFlightDock(value: unknown): value is FlightDockId {
  return (
    typeof value === "string" && OPEN_DOCKS.includes(value as FlightDockId)
  );
}

/** PvE baseline: guns, missiles and utility compete for energy and heat. */
export const FLIGHT_WEAPONS = {
  retrowflex: {
    bullet: 9,
    cadence: 12,
    missile: 31,
    energy: 5,
    bulletSpeed: 540,
  },
  vezrik: { bullet: 5, cadence: 9, missile: 24, energy: 5, bulletSpeed: 550 },
  dromvok: {
    bullet: 16,
    cadence: 23,
    missile: 42,
    energy: 11,
    bulletSpeed: 450,
  },
  tarkoz: { bullet: 6, cadence: 13, missile: 31, energy: 9, bulletSpeed: 530 },
  avarren: { bullet: 9, cadence: 14, missile: 33, energy: 5, bulletSpeed: 630 },
  vyssaro: { bullet: 9, cadence: 10, missile: 29, energy: 9, bulletSpeed: 590 },
} as const;

/** Forward and lateral positions in sprite pixels, along the hull heading. */
export const FLIGHT_HARDPOINTS: Readonly<
  Record<
    HullId,
    {
      gun: readonly [number, number];
      missile: readonly [number, number];
      engine: readonly [number, number];
    }
  >
> = {
  retrowflex: { gun: [19, 0], missile: [9, 5], engine: [-13, 5] },
  vezrik: { gun: [16, 0], missile: [8, 8], engine: [-15, 10] },
  dromvok: { gun: [18, 0], missile: [8, 12], engine: [-17, 7] },
  tarkoz: { gun: [17, 8], missile: [16, 0], engine: [-15, 6] },
  avarren: { gun: [22, 0], missile: [7, 8], engine: [-14, 5] },
  vyssaro: { gun: [21, 0], missile: [12, 6], engine: [-18, 11] },
};
