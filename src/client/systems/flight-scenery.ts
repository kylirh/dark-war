import { TRAFFIC_ROUTES } from "../../engine/flight/flight-ecology";
/** Original pixel-cluster art for the Baddlar system's navigable bodies. */
import { Container, Graphics } from "pixi.js";
import {
  FLIGHT_DOCKS,
  FlightDockId,
  OPEN_DOCKS,
} from "../../engine/flight/flight-content";

interface Body {
  radius: number;
  x: number;
  y: number;
  kind: "baddlar" | "jenivice" | "xennon" | "star";
}

const BODIES: Readonly<Record<Body["kind"], Body>> = {
  baddlar: { kind: "baddlar", x: 3280, y: 7120, radius: 218 },
  jenivice: { kind: "jenivice", x: 11720, y: 3800, radius: 205 },
  xennon: { kind: "xennon", x: 5070, y: 8310, radius: 104 },
  star: { kind: "star", x: 7800, y: 1200, radius: 245 },
};

const MOON_CRATERS = [
  [-0.42, -0.3, 0.23],
  [0.27, 0.15, 0.19],
  [0.63, -0.19, 0.16],
  [-0.16, 0.54, 0.32],
  [0.14, -0.52, 0.14],
];
const SEA = [0x263f68, 0x285679, 0x257888, 0x43a8a8];
const FOREST = [0x2c4955, 0x3e6b60, 0x61966d, 0xa6b773];
const ICE = [0x454f7e, 0x617fb0, 0x97b6ce, 0xd0e3e5];
const DESERT = [0x794957, 0xb36559, 0xd69868, 0xf0c17f];
const ASH = [0x543c55, 0x77505c, 0xa57770, 0xd6a18a];
const MOON = [0x423e55, 0x68617c, 0x9790a3, 0xc8bac1];
const FIRE = [0xdd735c, 0xf69b5d, 0xffc47c, 0xffe4a0];

function shade(body: Body, x: number, y: number): number | undefined {
  const length = x * x + y * y;
  if (length > 1) return undefined;
  const z = Math.sqrt(1 - length);
  const noise =
    Math.sin(x * 12 + Math.cos(y * 17)) +
    Math.cos(y * 21 + x * 9) * 0.6 +
    Math.sin(y * 58 + x * 32) * 0.25;
  const light = Math.max(0, z * 0.78 - x * 0.54 - y * 0.27);
  let terrain = SEA;
  let texture = noise * 0.13;
  switch (body.kind) {
    case "star":
      terrain = FIRE;
      texture = noise * 0.5 + 0.4;
      break;
    case "baddlar":
      terrain = noise + Math.sin((x + y) * 5) * 0.6 > 0.05 ? FOREST : SEA;
      if (
        terrain === FOREST &&
        Math.abs(y - x * 0.4 - 0.18) < 0.14 + noise * 0.06
      )
        terrain = ASH;
      if (
        Math.sin(y * 19 + x * 7 + Math.sin(x * 10) * 1.2) > 0.93 &&
        noise > 0.25
      )
        terrain = ICE;
      break;
    case "jenivice": {
      const meridian = x + y * 0.33 + 0.13 * (1 - z) + noise * 0.065;
      terrain = meridian < -0.16 ? DESERT : meridian > 0.16 ? ICE : FOREST;
      break;
    }
    case "xennon":
      terrain = MOON;
      for (const [cx, cy, radius] of MOON_CRATERS) {
        const distance = Math.hypot(x - cx, y - cy);
        if (distance < radius) texture -= 0.22;
        if (Math.abs(distance - radius) < 0.035)
          texture += x < cx ? 0.42 : -0.25;
      }
      break;
  }
  return terrain[Math.max(0, Math.min(3, Math.floor((light + texture) * 4)))];
}

function planet(body: Body): Graphics {
  const art = new Graphics();
  const unit = body.radius / 28;
  if (body.kind !== "xennon")
    art
      .circle(0, 0, body.radius + 5)
      .fill({ color: body.kind === "star" ? 0x9a4e51 : 0x345175, alpha: 0.6 });
  const colors = new Map<number, [number, number, number][]>();
  for (let y = -28; y <= 28; y++) {
    let run = -28;
    let previous: number | undefined;
    for (let x = -28; x <= 29; x++) {
      const color = shade(body, x / 28, y / 28);
      if (color === previous) continue;
      if (previous !== undefined) {
        const row = colors.get(previous) ?? [];
        row.push([run, y, x - run]);
        colors.set(previous, row);
      }
      run = x;
      previous = color;
    }
  }
  for (const [color, rows] of colors) {
    for (const [x, y, length] of rows)
      art.rect(x * unit, y * unit, length * unit + 0.3, unit + 0.3);
    art.fill(color);
  }
  art.position.set(body.x, body.y);
  return art;
}

function station(id: FlightDockId): Graphics {
  const relay = id === "lantern";
  const dock = FLIGHT_DOCKS[id];
  const art = new Graphics()
    .rect(-60, -12, 120, 24)
    .fill(0x485473)
    .rect(-24, -44, 48, 88)
    .fill(relay ? 0x81b7a2 : 0xb4816e)
    .rect(-19, -38, 38, 12)
    .fill(0xdcc48c)
    .rect(-15, -18, 30, 36)
    .fill(0x385a74)
    .rect(-46, -6, 15, 4)
    .rect(31, -6, 15, 4)
    .fill(0xffdc91)
    .rect(-4, -15, 8, 30)
    .fill(0x86d9bd);
  art.position.set(dock.x - 116, dock.y - 24);
  return art;
}

/** Static scenery shares its camera with docks and flight objects. */
export function flightScenery(): Container {
  const layer = new Container();
  layer.addChild(planet(BODIES.star));
  const lanes = new Graphics();
  for (const route of TRAFFIC_ROUTES) {
    for (let index = 1; index < route.length; index++) {
      const from = route[index - 1];
      const to = route[index];
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      for (let along = 160; along < distance - 130; along += 72) {
        lanes.rect(
          from.x + ((to.x - from.x) * along) / distance,
          from.y + ((to.y - from.y) * along) / distance,
          5,
          3,
        );
      }
    }
  }
  lanes.fill({ color: 0x80c7c0, alpha: 0.43 });
  layer.addChild(lanes);
  for (const id of OPEN_DOCKS) {
    if (id === "lantern" || id === "switchyard") layer.addChild(station(id));
    else layer.addChild(planet(BODIES[id]));
  }
  return layer;
}
