import { TRAFFIC_ROUTES } from "../../engine/flight/flight-ecology";
/** Original cut-paper art for the Baddlar system's navigable bodies. */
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
/** Cut-paper colors: shaded, base, lit. */
const SEA = [0x1f6f96, 0x2c93b4, 0x4dc6c9];
const MEADOW = [0xb85a78, 0xe88c8e, 0xf7a3b0];
const SAND = [0xd69a6a, 0xf9d9a0, 0xffe9c2];
const GROVE = [0x155f6b, 0x1d8f8f, 0x52b9a2];
const ICE = [0x8f86d0, 0xbfe3f0, 0xfff6e0];
const DESERT = [0xb8492f, 0xf0803c, 0xf9a826];
const MOON = [0x5d3f8f, 0x8a62b8, 0xb391d9];
const CRATER = [0x4b376b, 0x5d3f8f, 0x7a52a8];
const FIRE = [0xf9a826, 0xffc95c, 0xffe9a0];
const SKY_SHADOW = 0x1a1030;
/** Screen pixels covered by one drawn pixel of a planet. */
const PLANET_PIXEL = 3;

function shade(body: Body, x: number, y: number): number | undefined {
  const length = x * x + y * y;
  if (length > 1) return undefined;
  const z = Math.sqrt(1 - length);
  const coast =
    Math.sin(x * 5 + Math.cos(y * 4)) + Math.cos(y * 6 + x * 3) * 0.7;
  const ripple = Math.sin(y * 17 + x * 6) * 0.03;
  const light = z * 0.62 - x * 0.52 - y * 0.46 + ripple;
  let paper = SEA;
  switch (body.kind) {
    case "star":
      paper = FIRE;
      break;
    case "baddlar":
      if (coast > 0.95) paper = GROVE;
      else if (coast > 0.3) paper = MEADOW;
      else if (coast > 0.14) paper = SAND;
      break;
    case "jenivice": {
      const meridian = x + y * 0.33 + Math.sin(y * 9) * 0.05;
      paper = meridian < -0.22 ? DESERT : meridian > 0.22 ? ICE : GROVE;
      break;
    }
    case "xennon":
      paper = MOON;
      for (const [cx, cy, radius] of MOON_CRATERS)
        if (Math.hypot(x - cx, y - cy) < radius) paper = CRATER;
      break;
  }
  return paper[light > 0.72 ? 2 : light > 0.12 ? 1 : 0];
}

function planet(body: Body): Graphics {
  const art = new Graphics();
  const steps = Math.round(body.radius / PLANET_PIXEL);
  if (body.kind === "star") {
    // Sunflower petals, in two cut layers.
    for (const [color, reach, turn] of [
      [0xee5547, 1.34, 0],
      [0xf0803c, 1.22, 0.5],
    ]) {
      for (let index = 0; index < 18; index++) {
        const angle = ((index + turn) / 18) * Math.PI * 2;
        const point = (at: number, distance: number): [number, number] => [
          Math.round(Math.cos(at) * body.radius * distance),
          Math.round(Math.sin(at) * body.radius * distance),
        ];
        art.poly([
          ...point(angle - 0.19, 0.95),
          ...point(angle - 0.1, reach - 0.1),
          ...point(angle, reach),
          ...point(angle + 0.1, reach - 0.1),
          ...point(angle + 0.19, 0.95),
        ]);
      }
      art.fill(color);
    }
  } else {
    art
      .circle(body.radius * 0.09, body.radius * 0.11, body.radius)
      .fill(SKY_SHADOW);
  }
  const colors = new Map<number, [number, number, number][]>();
  for (let y = -steps; y <= steps; y++) {
    let run = -steps;
    let previous: number | undefined;
    for (let x = -steps; x <= steps + 1; x++) {
      const color = shade(body, x / steps, y / steps);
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
      art.rect(
        x * PLANET_PIXEL,
        y * PLANET_PIXEL,
        length * PLANET_PIXEL,
        PLANET_PIXEL,
      );
    art.fill(color);
  }
  art.position.set(body.x, body.y);
  return art;
}

function station(id: FlightDockId): Graphics {
  const relay = id === "lantern";
  const dock = FLIGHT_DOCKS[id];
  const body = relay ? 0xffc95c : 0xee5547;
  const art = new Graphics()
    .rect(-52, -4, 120, 24)
    .rect(-16, -36, 48, 88)
    .fill(SKY_SHADOW)
    // Solar wings: two cream shutters on a plum spar.
    .rect(-60, -3, 120, 6)
    .fill(0x3b2255)
    .rect(-60, -12, 30, 24)
    .rect(30, -12, 30, 24)
    .fill(0x8fd0e8)
    .rect(-51, -12, 2, 24)
    .rect(-41, -12, 2, 24)
    .rect(39, -12, 2, 24)
    .rect(49, -12, 2, 24)
    .fill(0x4a8fc0)
    // The hull: a lantern for the relay, a mailbox for the switchyard.
    .rect(-24, -40, 48, 80)
    .fill(body)
    .rect(12, -40, 12, 80)
    .fill(relay ? 0xf0803c : 0xb8323c)
    .rect(-18, -46, 36, 8)
    .rect(-18, 38, 36, 8)
    .fill(0x1d8f8f)
    .rect(-15, -28, 30, 44)
    .fill(0x3b2255)
    .rect(-12, -25, 24, 38)
    .fill(0xffe9c2)
    .rect(-1, -25, 2, 38)
    .rect(-12, -7, 24, 2)
    .fill(0x3b2255)
    .rect(-15, 22, 30, 5)
    .fill(0xfff6e0);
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
  lanes.fill({ color: 0xffe9c2, alpha: 0.35 });
  layer.addChild(lanes);
  for (const id of OPEN_DOCKS) {
    if (id === "lantern" || id === "switchyard") layer.addChild(station(id));
    else layer.addChild(planet(BODIES[id]));
  }
  return layer;
}
