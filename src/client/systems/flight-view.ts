import { flightScenery } from "./flight-scenery";
import { FLIGHT_DOCKS, OPEN_DOCKS } from "../../engine/flight/flight-content";
/** Pixi presentation of a tileless flight world, using the main game renderer. */
import { Container, Graphics, GraphicsContext } from "pixi.js";
import { HULLS } from "../../engine/flight/flight-content";
import {
  FlightRock,
  FlightShip,
  FlightState,
} from "../../engine/flight/flight-world";
import { RandomNumberGenerator } from "../../engine/utils/rng";

const STAR_TILE = 1600;
const STAR_LAYERS = [
  { count: 145, color: 0x52688c, depth: 0.25, size: 1 },
  { count: 74, color: 0xa5b7cf, depth: 0.55, size: 2 },
] as const;

function rockArt(rock: FlightRock): Graphics {
  const radius = rock.radius;
  const body = new Graphics();
  const shape = [
    -0.86, -0.26, -0.53, -0.91, 0.12, -0.97, 0.79, -0.58, 0.99, 0.04, 0.63,
    0.72, -0.03, 0.91, -0.72, 0.59,
  ];
  body.poly(shape.map((value) => Math.round(value * radius))).fill(0x494b6f);
  body
    .poly(
      [
        -0.86, -0.26, -0.53, -0.91, 0.12, -0.97, 0.79, -0.58, 0.36, -0.43, -0.3,
        -0.44, -0.51, 0,
      ].map((value) => Math.round(value * radius)),
    )
    .fill(0x75789a);
  body
    .ellipse(radius * 0.27, radius * 0.18, radius * 0.19, radius * 0.12)
    .fill(0x313653);
  body.position.set(rock.x, rock.y);
  return body;
}

function shipArt(ship: FlightShip): Graphics {
  const hull = HULLS[ship.hull];
  return new Graphics()
    .poly([
      -12, -13, 1, -13, 7, -7, 16, -3, 20, 0, 16, 3, 7, 7, 1, 13, -12, 13, -9,
      5, -14, 4, -14, -4, -9, -5,
    ])
    .fill(hull.color)
    .poly([-14, -4, 4, -4, 19, 0, 4, 4, -14, 4])
    .fill(hull.accent)
    .poly([-11, -13, 1, -13, 7, -7, -9, -5])
    .fill(0xe8dccc)
    .rect(-4, -2, 9, 4)
    .fill(0x234a63)
    .rect(0, -2, 5, 2)
    .fill(0x86e1d7)
    .rect(-15, -7, 5, 3)
    .fill(0x343f61)
    .rect(-15, 4, 5, 3)
    .fill(0x343f61);
}

/** Draws flight with no dependency on ground tiles or camera state. */
export class FlightView {
  readonly stage = new Container();
  private readonly background = new Graphics();
  private readonly stars: {
    depth: number;
    context: GraphicsContext;
    tiles: Graphics[];
  }[];
  private readonly world = new Container();
  private readonly rockLayer = new Container();
  private readonly projectiles = new Graphics();
  private readonly ships = new Map<
    string,
    { root: Container; exhaust: Graphics }
  >();
  private readonly beacon = new Graphics();
  private width = 0;
  private height = 0;

  constructor(dock: FlightRock, system = false) {
    const random = new RandomNumberGenerator(1810);
    this.stars = STAR_LAYERS.map(({ count, color, depth, size }) => {
      const context = new GraphicsContext();
      for (let index = 0; index < count; index++) {
        context.rect(random.int(STAR_TILE), random.int(STAR_TILE), size, size);
      }
      context.fill(color);
      return { depth, context, tiles: [] };
    });
    if (system) {
      this.world.addChild(flightScenery());
      for (const id of OPEN_DOCKS) {
        const marker = FLIGHT_DOCKS[id];
        const beacon = new Graphics()
          .circle(0, 0, marker.radius)
          .stroke({ color: 0x71d6bd, width: 1, alpha: 0.48 });
        beacon.position.set(marker.x, marker.y);
        this.world.addChild(beacon);
      }
    }
    this.selectBeacon(dock);
    this.world.addChild(this.rockLayer, this.beacon, this.projectiles);
    this.stage.addChild(this.background, this.world);
  }

  /** Highlight the beacon selected by the navigator. */
  public selectBeacon(dock: FlightRock): void {
    this.beacon
      .clear()
      .circle(0, 0, dock.radius)
      .stroke({ color: 0x71d6bd, width: 2, alpha: 0.8 })
      .circle(0, 0, 10)
      .stroke({ color: 0xafefe2, width: 2 });
    this.beacon.position.set(dock.x, dock.y);
  }

  /** Rebuild the cached rock layer when entering a world or its field changes. */
  public setRocks(rocks: readonly FlightRock[]): void {
    for (const node of this.rockLayer.removeChildren())
      node.destroy({ context: true });
    for (const rock of rocks) this.rockLayer.addChild(rockArt(rock));
  }

  /** Draw the current state at the fixed-step interpolation fraction. */
  public update(
    state: FlightState,
    focus: FlightShip,
    width: number,
    height: number,
    alpha: number,
  ): void {
    const cameraX =
      focus.previousX + (focus.x - focus.previousX) * alpha + focus.vx * 0.28;
    const cameraY =
      focus.previousY + (focus.y - focus.previousY) * alpha + focus.vy * 0.28;
    if (this.width !== width || this.height !== height) {
      this.width = width;
      this.height = height;
      this.background.clear().rect(0, 0, width, height).fill(0x121c35);
    }
    for (const layer of this.stars) {
      const columns = Math.ceil(width / STAR_TILE) + 1;
      const rows = Math.ceil(height / STAR_TILE) + 1;
      const offsetX =
        ((((-cameraX * layer.depth) % STAR_TILE) + STAR_TILE) % STAR_TILE) -
        STAR_TILE;
      const offsetY =
        ((((-cameraY * layer.depth) % STAR_TILE) + STAR_TILE) % STAR_TILE) -
        STAR_TILE;
      while (layer.tiles.length < rows * columns) {
        const tile = new Graphics(layer.context);
        layer.tiles.push(tile);
        this.stage.addChildAt(tile, this.stage.getChildIndex(this.world));
      }
      layer.tiles.forEach((tile, index) => {
        tile.visible = index < rows * columns;
        tile.position.set(
          Math.round(offsetX + (index % columns) * STAR_TILE),
          Math.round(offsetY + Math.floor(index / columns) * STAR_TILE),
        );
      });
    }
    this.world.position.set(
      Math.round(width / 2 - cameraX),
      Math.round(height / 2 - cameraY),
    );
    this.projectiles.clear();
    for (const shot of state.projectiles ?? []) {
      if (
        Math.abs(shot.x - cameraX) > width / 2 + 65 ||
        Math.abs(shot.y - cameraY) > height / 2 + 65
      )
        continue;
      const color = shot.hostile ? 0xff987b : 0x9ff4d8;
      if (shot.type === "mine") {
        this.projectiles.circle(shot.x, shot.y, 5).fill(0xedbe71);
      } else {
        this.projectiles.moveTo(shot.x, shot.y);
        this.projectiles
          .lineTo(shot.x - shot.vx * 0.028, shot.y - shot.vy * 0.028)
          .stroke({ color, width: shot.type === "bullet" ? 2 : 5 });
      }
    }
    const visibleIds = new Set<string>();
    for (const ship of state.ships) {
      visibleIds.add(ship.id);
      let view = this.ships.get(ship.id);
      if (!view) {
        const root = new Container();
        const exhaust = new Graphics()
          .poly([-14, -6, -30, -4, -14, 0, -30, 5, -14, 7])
          .fill(0x78dbd3);
        root.addChild(exhaust, shipArt(ship));
        this.world.addChild(root);
        view = { root, exhaust };
        this.ships.set(ship.id, view);
      }
      const turn = ship.heading - ship.previousHeading;
      view.root.position.set(
        Math.round(ship.previousX + (ship.x - ship.previousX) * alpha),
        Math.round(ship.previousY + (ship.y - ship.previousY) * alpha),
      );
      view.root.rotation =
        ship.previousHeading +
        Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
      view.root.alpha = ship.vitals.cloaked ? 0.34 : 1;
      view.exhaust.visible = ship.thrusting > 0 && !ship.vitals.cloaked;
      view.exhaust.scale.x = 0.68 + (state.tick % 6) * 0.055;
    }
    for (const [id, view] of this.ships) {
      if (visibleIds.has(id)) continue;
      view.root.destroy({ children: true, context: true });
      this.ships.delete(id);
    }
  }

  /** Release the scene and explicitly free the shared star contexts. */
  public destroy(): void {
    for (const layer of this.stars) {
      for (const tile of layer.tiles) tile.destroy({ context: false });
      layer.context.destroy();
    }
    this.stage.destroy({ children: true, context: true });
  }
}
