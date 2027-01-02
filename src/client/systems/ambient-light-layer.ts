/**
 * Tints an outdoor scene for the time of day and opens warm pools around lamps.
 *
 * Each frame draws the ambient color plus one additive sprite per nearby lamp
 * into a half-resolution texture, then multiplies that texture over the world.
 * Full daylight skips the pass entirely.
 */
import {
  Container,
  RenderTexture,
  Sprite,
  Texture,
  type WebGLRenderer,
} from "pixi.js";
import { FixtureType, StructureType } from "../../engine/core/world-semantics";
import { getWorldTime } from "../../engine/core/world-clock";
import { CELL_CONFIG, GameState } from "../../engine/types";
import { nearestWrappedImage, wrapValue } from "../../engine/utils/wrap";
import { ambientLight, lampStrength } from "./daylight";

/** World pixels per light-texture pixel. */
const LIGHT_CELL = 2;
const LAMP_RADIUS = 136;
/** Each ring's reach and strength, from the inside out. */
const LAMP_RINGS = [
  [0.34, 1],
  [0.66, 0.62],
  [1, 0.26],
] as const;
/** Added to the ambient color, so a lit area ends up warm cream. */
const LAMP_TINT = 0xb8843c;
/** Brightness of a remembered lamp, matching the dimming of explored tiles. */
const REMEMBERED_LAMP = 0.45;

/** Most lamps drawn in one frame; the nearest to the view center win. */
export const MAX_VISIBLE_LAMPS = 32;

export interface LampView {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LampLight {
  worldX: number;
  worldY: number;
  strength: number;
  tint?: number;
}

/**
 * Lamps whose pools can reach the view, in unwrapped window coordinates.
 * Unexplored lamps are left out so their light cannot reveal them.
 */
export function collectLamps(state: GameState, view: LampView): LampLight[] {
  const { mapWidth, mapHeight, worldPlane, explored, visible } = state;
  const { fixture, structure } = worldPlane.layers;
  const { w, h } = CELL_CONFIG;
  const lamps: LampLight[] = [];
  if (view.width <= 0 || view.height <= 0) return lamps;
  // Lamp heads sit above their tile, so the lower edge needs one more row.
  const lastRow = Math.floor((view.top + view.height + LAMP_RADIUS) / h) + 1;
  const lastColumn = Math.floor((view.left + view.width + LAMP_RADIUS) / w);
  for (let y = Math.floor((view.top - LAMP_RADIUS) / h); y <= lastRow; y++) {
    const row = wrapValue(y, mapHeight) * mapWidth;
    for (
      let x = Math.floor((view.left - LAMP_RADIUS) / w);
      x <= lastColumn;
      x++
    ) {
      const index = row + wrapValue(x, mapWidth);
      const streetlight = fixture[index] === FixtureType.LIGHT;
      if (!streetlight && structure[index] !== StructureType.WORKSHOP) continue;
      if (state.options.fov && !explored.has(index)) continue;
      const seen =
        !state.options.fov || state.enhancedVision || visible.has(index);
      lamps.push({
        worldX: (x + 0.5) * w,
        worldY: (y + (streetlight ? 0.2 : 0.6)) * h,
        strength: seen ? 1 : REMEMBERED_LAMP,
      });
    }
  }
  if (lamps.length <= MAX_VISIBLE_LAMPS) return lamps;
  const centerX = view.left + view.width / 2;
  const centerY = view.top + view.height / 2;
  const distance = (lamp: LampLight) =>
    Math.hypot(lamp.worldX - centerX, lamp.worldY - centerY);
  return lamps
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, MAX_VISIBLE_LAMPS);
}

/** Collect brief lights only from visible events on the wrapped surface. */
export function effectLights(
  state: GameState,
  view: LampView,
  brightness: number,
  reduced: boolean,
): LampLight[] {
  const result: LampLight[] = [];
  if (reduced || !(brightness > 0) || view.width <= 0 || view.height <= 0)
    return result;
  const ids = new Set<string>();
  const { w, h } = CELL_CONFIG;
  const width = state.mapWidth * w,
    height = state.mapHeight * h;
  for (const effect of state.effects) {
    const { type, id, worldX, worldY, ageTicks, durationTicks } = effect;
    if (
      (type !== "explosion" && type !== "spark") ||
      !id ||
      ids.has(id) ||
      !Number.isFinite(worldX) ||
      !Number.isFinite(worldY) ||
      !Number.isFinite(durationTicks) ||
      !(ageTicks >= 0 && ageTicks < durationTicks)
    )
      continue;
    const index =
      Math.floor(wrapValue(worldY, height) / h) * state.mapWidth +
      Math.floor(wrapValue(worldX, width) / w);
    if (state.options.fov && !state.visible.has(index)) continue;
    const x = nearestWrappedImage(worldX, view.left + view.width / 2, width);
    const y = nearestWrappedImage(worldY, view.top + view.height / 2, height);
    if (
      x < view.left - LAMP_RADIUS ||
      x > view.left + view.width + LAMP_RADIUS ||
      y < view.top - LAMP_RADIUS ||
      y > view.top + view.height + LAMP_RADIUS
    )
      continue;
    ids.add(id);
    const warm = type === "explosion";
    result.push({
      worldX: x,
      worldY: y,
      tint: warm ? 0xf7a823 : 0x4cc4c8,
      strength: (warm ? 0.85 : 0.4) * (1 - ageTicks / durationTicks),
    });
    if (result.length === 8) break;
  }
  return result;
}

export class AmbientLightLayer {
  private readonly reduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );

  /** Retire owned offscreen resources when the game closes. */
  public dispose(): void {
    this.lights.destroy({ children: true });
    this.pool.length = 0;
    this.overlay.destroy();
    this.texture?.destroy(true);
    this.lampTexture?.destroy(true);
  }
  private readonly lights = new Container();
  private readonly pool: Sprite[] = [];
  private readonly overlay = new Sprite();
  private texture?: RenderTexture;
  private lampTexture?: Texture;

  /** Add the overlay above the world and below callouts. */
  constructor(parent: Container) {
    this.overlay.blendMode = "multiply";
    this.overlay.scale.set(LIGHT_CELL);
    this.overlay.visible = false;
    parent.addChild(this.overlay);
  }

  public render(
    renderer: WebGLRenderer,
    state: GameState,
    view: LampView,
  ): void {
    // Only the open city has a sky. Interiors, caves and other worlds keep
    // their own lighting.
    const outdoors = state.levelKind === "outside" && !state.terrainPrototype;
    const { hour } = getWorldTime(state);
    const ambient = ambientLight(hour);
    this.overlay.visible = outdoors && ambient.some((channel) => channel < 1);
    if (!this.overlay.visible) {
      for (const light of this.pool) light.visible = false;
      return;
    }

    // Anchor light cells to the world so pools do not shimmer as the camera
    // moves. The spare cells cover that offset and screen shake.
    const margin = LIGHT_CELL * 8;
    const left = Math.floor((view.left - margin) / LIGHT_CELL) * LIGHT_CELL;
    const top = Math.floor((view.top - margin) / LIGHT_CELL) * LIGHT_CELL;
    const width = Math.ceil((view.width + margin * 2) / LIGHT_CELL) + 1;
    const height = Math.ceil((view.height + margin * 2) / LIGHT_CELL) + 1;
    // A resized texture leaves the overlay sprite at its old size, so replace it.
    if (this.texture?.width !== width || this.texture.height !== height) {
      this.texture?.destroy(true);
      this.texture = RenderTexture.create({
        width,
        height,
        scaleMode: "nearest",
      });
      this.overlay.texture = this.texture;
    }

    const brightness = lampStrength(hour);
    const lamps = brightness > 0 ? collectLamps(state, view) : [];
    lamps.push(...effectLights(state, view, brightness, this.reduced.matches));
    lamps.forEach((lamp, index) => {
      const light = this.lightAt(index);
      light.tint = lamp.tint ?? LAMP_TINT;
      light.visible = true;
      light.x = Math.round((lamp.worldX - left) / LIGHT_CELL);
      light.y = Math.round((lamp.worldY - top) / LIGHT_CELL);
      light.alpha = lamp.strength * brightness;
    });
    for (let i = lamps.length; i < this.pool.length; i++)
      this.pool[i].visible = false;

    renderer.render({
      container: this.lights,
      target: this.texture,
      clear: true,
      clearColor: [...ambient, 1],
    });
    this.overlay.x = left - view.left;
    this.overlay.y = top - view.top;
  }

  private lightAt(index: number): Sprite {
    const existing = this.pool[index];
    if (existing) return existing;
    this.lampTexture ??= createLampTexture();
    const light = new Sprite(this.lampTexture);
    light.anchor.set(0.5);
    light.blendMode = "add";
    light.tint = LAMP_TINT;
    this.pool.push(light);
    this.lights.addChild(light);
    return light;
  }
}

function createLampTexture(): Texture {
  const radius = LAMP_RADIUS / LIGHT_CELL;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = radius * 2;
  const context = canvas.getContext("2d")!;
  const pixels = context.createImageData(radius * 2, radius * 2);
  for (let y = 0; y < radius * 2; y++) {
    for (let x = 0; x < radius * 2; x++) {
      const distance = Math.hypot(x + 0.5 - radius, y + 0.5 - radius) / radius;
      const offset = (y * radius * 2 + x) * 4;
      pixels.data.fill(255, offset, offset + 3);
      // Flat rings with hard edges, like the rest of the art.
      const ring = LAMP_RINGS.find(([reach]) => distance < reach);
      pixels.data[offset + 3] = 255 * (ring?.[1] ?? 0);
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = "nearest";
  return texture;
}
