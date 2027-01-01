/** Pixi presentation of a tileless flight world, using the main game renderer. */
import { flightScenery } from "./flight-scenery";
import {
  FLIGHT_DOCKS,
  FLIGHT_HARDPOINTS,
  OPEN_DOCKS,
} from "../../engine/flight/flight-content";
import { Container, Graphics, GraphicsContext } from "pixi.js";
import { drawHull, drawHullShadow } from "./flight-hull-art";
import { PRACTICE_ZONE } from "../../engine/flight/flight-ecology";
import {
  FlightRock,
  FlightShip,
  FlightState,
} from "../../engine/flight/flight-world";
import { RandomNumberGenerator } from "../../engine/utils/rng";

/** Seconds of travel the camera looks ahead of the ship. */
export const FLIGHT_CAMERA_LEAD = 0.28;
const STAR_TILE = 1600;
const STAR_LAYERS = [
  { count: 145, color: 0x7a5cb0, depth: 0.25, size: 1 },
  { count: 74, color: 0xffe9c2, depth: 0.55, size: 2 },
] as const;

function rockArt(rock: FlightRock): Graphics {
  const radius = rock.radius;
  const body = new Graphics();
  const points = (shape: number[], offset = 0): number[] =>
    shape.map((value) => Math.round(value * radius) + offset);
  const shape = [
    -0.86, -0.26, -0.53, -0.91, 0.12, -0.97, 0.79, -0.58, 0.99, 0.04, 0.63,
    0.72, -0.03, 0.91, -0.72, 0.59,
  ];
  body.poly(points(shape, 5)).fill(0x1a1030);
  body.poly(points(shape)).fill(0x7a52a8);
  body
    .poly(
      points([
        -0.86, -0.26, -0.53, -0.91, 0.12, -0.97, 0.79, -0.58, 0.36, -0.43, -0.3,
        -0.44, -0.51, 0,
      ]),
    )
    .fill(0xa07acb);
  body
    .ellipse(radius * 0.27, radius * 0.18, radius * 0.19, radius * 0.12)
    .fill(0x553a80);
  body.position.set(rock.x, rock.y);
  return body;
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
  private readonly indicators = new Graphics();
  private readonly reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  private target?: FlightRock;
  private readonly ships = new Map<
    string,
    {
      root: Container;
      shadow: Graphics;
      exhaust: Graphics;
      flash: Graphics;
    }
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
      this.world.addChild(
        new Graphics()
          .circle(PRACTICE_ZONE.x, PRACTICE_ZONE.y, PRACTICE_ZONE.radius)
          .stroke({ color: 0xf7a3b0, width: 2, alpha: 0.5 }),
      );
      for (const id of OPEN_DOCKS) {
        const marker = FLIGHT_DOCKS[id];
        const beacon = new Graphics()
          .circle(0, 0, marker.radius)
          .stroke({ color: 0x7fd6c2, width: 1, alpha: 0.48 });
        beacon.position.set(marker.x, marker.y);
        this.world.addChild(beacon);
      }
    }
    this.selectBeacon(dock);
    this.world.addChild(this.rockLayer, this.beacon, this.projectiles);
    this.stage.addChild(this.background, this.world, this.indicators);
  }

  /** Highlight the beacon selected by the navigator. */
  public selectBeacon(dock: FlightRock): void {
    this.target = dock;
    this.beacon
      .clear()
      .circle(0, 0, dock.radius)
      .stroke({ color: 0x7fd6c2, width: 2, alpha: 0.8 })
      .circle(0, 0, 10)
      .stroke({ color: 0xfff6e0, width: 2 });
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
      focus.previousX +
      (focus.x - focus.previousX) * alpha +
      focus.vx * FLIGHT_CAMERA_LEAD;
    const cameraY =
      focus.previousY +
      (focus.y - focus.previousY) * alpha +
      focus.vy * FLIGHT_CAMERA_LEAD;
    if (this.width !== width || this.height !== height) {
      this.width = width;
      this.height = height;
      this.background.clear().rect(0, 0, width, height).fill(0x2a1b45);
    }
    for (const layer of this.stars) {
      const columns = Math.ceil(width / STAR_TILE) + 1;
      const rows = Math.ceil(height / STAR_TILE) + 1;
      const depth = this.reducedMotion.matches ? 0.16 : layer.depth;
      const offsetX =
        ((((-cameraX * depth) % STAR_TILE) + STAR_TILE) % STAR_TILE) -
        STAR_TILE;
      const offsetY =
        ((((-cameraY * depth) % STAR_TILE) + STAR_TILE) % STAR_TILE) -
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
    for (const node of this.rockLayer.children) {
      node.visible =
        Math.abs(node.x - cameraX) < width / 2 + 70 &&
        Math.abs(node.y - cameraY) < height / 2 + 70;
    }
    this.indicators.clear();
    const target = this.target;
    if (target) {
      const dx = target.x - cameraX;
      const dy = target.y - cameraY;
      if (Math.abs(dx) > width / 2 - 22 || Math.abs(dy) > height / 2 - 22) {
        const scale = Math.min(
          (width / 2 - 22) / Math.abs(dx),
          (height / 2 - 22) / Math.abs(dy),
        );
        const x = width / 2 + dx * scale;
        const y = height / 2 + dy * scale;
        const a = Math.atan2(dy, dx);
        this.indicators
          .poly([
            x + Math.cos(a) * 8,
            y + Math.sin(a) * 8,
            x + Math.cos(a + 2.45) * 10,
            y + Math.sin(a + 2.45) * 10,
            x + Math.cos(a - 2.45) * 10,
            y + Math.sin(a - 2.45) * 10,
          ])
          .fill(0xffc95c);
      }
    }
    const radarX = width - 72;
    const radarY = height - 72;
    const radarRadius = 50;
    if (width > 330 && height > 260) {
      this.indicators
        .circle(radarX, radarY, radarRadius)
        .fill({ color: 0x3b2255, alpha: 0.9 })
        .circle(radarX, radarY, radarRadius)
        .stroke({ color: 0xffe9c2, width: 2 })
        .circle(radarX, radarY, 3)
        .fill(0xfff6e0);
      for (const ship of state.ships) {
        if (ship === focus || ship.vitals.armor <= 0 || ship.vitals.cloaked)
          continue;
        const dx = ship.x - focus.x;
        const dy = ship.y - focus.y;
        if (Math.hypot(dx, dy) >= 1600) continue;
        this.indicators
          .circle(
            radarX + (dx / 1600) * radarRadius,
            radarY + (dy / 1600) * radarRadius,
            2,
          )
          .fill(ship.hostile ? 0xff6a5a : 0xa8f0d8);
      }
    }
    this.projectiles.clear();
    for (const shot of state.projectiles ?? []) {
      if (
        Math.abs(shot.x - cameraX) > width / 2 + 65 ||
        Math.abs(shot.y - cameraY) > height / 2 + 65
      )
        continue;
      const color = shot.hostile ? 0xff6a5a : 0xa8f0d8;
      if (shot.type === "mine") {
        this.projectiles.circle(shot.x, shot.y, 5).fill(0xf9a826);
      } else {
        this.projectiles.moveTo(shot.x, shot.y);
        this.projectiles
          .lineTo(shot.x - shot.vx * 0.028, shot.y - shot.vy * 0.028)
          .stroke({ color, width: shot.type === "bullet" ? 2 : 5 });
      }
    }
    for (const item of state.salvage ?? []) {
      if (
        Math.abs(item.x - cameraX) > width / 2 + 50 ||
        Math.abs(item.y - cameraY) > height / 2 + 50
      )
        continue;
      this.projectiles
        .rect(item.x - 4, item.y - 4, 8, 8)
        .fill(0xb8693f)
        .rect(item.x - 2, item.y - 3, 2, 6)
        .fill(0xffc95c);
    }
    const flashes = new Set(
      (state.projectiles ?? [])
        .filter((shot) => state.tick - shot.born <= 3)
        .map((shot) => shot.ownerId),
    );
    const visibleIds = new Set<string>();
    for (const ship of state.ships) {
      if (
        ship.vitals.armor <= 0 ||
        (ship !== focus &&
          ship.vitals.cloaked &&
          Math.hypot(ship.x - focus.x, ship.y - focus.y) > 95)
      )
        continue;
      visibleIds.add(ship.id);
      let view = this.ships.get(ship.id);
      if (!view) {
        const root = new Container();
        const [engine, port] = FLIGHT_HARDPOINTS[ship.hull].engine;
        const exhaust = new Graphics();
        for (const y of [-port, port])
          exhaust
            .poly([engine - 2, y - 3, engine - 19, y, engine - 2, y + 3])
            .fill(0xff6a5a)
            .poly([engine - 2, y - 2, engine - 12, y, engine - 2, y + 2])
            .fill(0xffe9a0);
        const flash = new Graphics();
        const [nose, barrel] = FLIGHT_HARDPOINTS[ship.hull].gun;
        for (const y of barrel ? [-barrel, barrel] : [0])
          flash.poly([nose, y - 3, nose + 9, y, nose, y + 3]).fill(0xffe9a0);
        root.addChild(exhaust, drawHull(ship.hull), flash);
        const shadow = drawHullShadow(ship.hull);
        this.world.addChild(shadow, root);
        view = { root, shadow, exhaust, flash };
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
      // The light stays at the upper left however the ship turns.
      view.shadow.position.set(view.root.x + 5, view.root.y + 6);
      view.shadow.rotation = view.root.rotation;
      view.shadow.visible = !ship.vitals.cloaked;
      view.flash.visible = !this.reducedMotion.matches && flashes.has(ship.id);
      view.root.alpha = ship.vitals.cloaked ? 0.34 : 1;
      view.exhaust.visible = ship.thrusting > 0 && !ship.vitals.cloaked;
      view.exhaust.scale.x = this.reducedMotion.matches
        ? 0.85
        : 0.68 + (state.tick % 6) * 0.055;
    }
    for (const [id, view] of this.ships) {
      if (visibleIds.has(id)) continue;
      view.root.destroy({ children: true, context: true });
      view.shadow.destroy({ context: true });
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
