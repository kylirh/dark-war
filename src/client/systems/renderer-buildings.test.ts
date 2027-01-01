/** Building pass and construction preview, driven without a GPU renderer. */
import { describe, expect, it } from "vitest";
import { Container, Graphics, Sprite, Texture, TextureSource } from "pixi.js";
import { Renderer } from "./renderer";
import { BuildingRenderIndex } from "./building-render-index";
import { buildingArt } from "./building-art";
import { EntityKind } from "../../engine/types";
import {
  buildingCells,
  type BuildingPlacement,
} from "../../engine/content/buildings";
import type { GameState } from "../../engine/types";
import type { BuildingPreview } from "../../engine/systems/construction";

interface View {
  left: number;
  top: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  worldW: number;
  worldH: number;
  wraps: boolean;
  centerX: number;
  centerY: number;
}

interface Harness {
  spritePool: Sprite[];
  graphicsPool: Graphics[];
  entityContainer: Container;
  mapContainer: Container;
  constructionSheet?: Texture;
  constructionFrames: Map<number, Texture>;
  buildingIndex: BuildingRenderIndex;
  buildingInstances: unknown[];
  buildingFade: Map<string, number>;
  lastBuildingFadeMs?: number;
  reduceMotion: boolean;
  outlines: Map<Texture, Texture>;
  shadowSheets: Map<TextureSource, Texture>;
  renderPlacedBuildings(
    state: GameState,
    view: View,
    nowMs: number,
    seated: readonly string[] | undefined,
  ): void;
  renderBuildingPreview(preview: BuildingPreview, view: View): void;
  destroyFrameChildren(container: Container): void;
}

const W = 64;
const H = 64;

function harness(reduceMotion = true): Harness {
  const r = Object.create(Renderer.prototype) as Harness;
  r.spritePool = [];
  r.graphicsPool = [];
  r.entityContainer = new Container();
  r.mapContainer = new Container();
  r.constructionSheet = new Texture({
    source: new TextureSource({ width: 1024, height: 1024 }),
  });
  r.constructionFrames = new Map();
  r.buildingIndex = new BuildingRenderIndex(32, 32);
  r.buildingInstances = [];
  r.buildingFade = new Map();
  r.reduceMotion = reduceMotion;
  r.outlines = new Map();
  r.shadowSheets = new Map();
  return r;
}

function stateWith(
  placements: BuildingPlacement[],
  options: {
    fov?: boolean;
    explored?: number[];
    visible?: number[];
    player?: { worldX: number; worldY: number };
    others?: { id: string; kind: EntityKind; worldX: number; worldY: number }[];
  } = {},
): GameState {
  const withGrid = <T extends { worldX: number; worldY: number }>(e: T) => ({
    ...e,
    get gridX() {
      return Math.floor(e.worldX / 32);
    },
    get gridY() {
      return Math.floor(e.worldY / 32);
    },
  });
  const player = withGrid({
    id: "p1",
    kind: EntityKind.PLAYER,
    ...(options.player ?? { worldX: 16, worldY: 16 }),
  });
  const others = (options.others ?? []).map(withGrid);
  return {
    mapWidth: W,
    mapHeight: H,
    worldPlane: {
      buildings: new Map(placements.map((p) => [p.id, p])),
      reservations: new Map(),
      buildingRevision: 1,
    },
    options: { fov: options.fov ?? false },
    explored: new Set(options.explored ?? []),
    visible: new Set(options.visible ?? []),
    enhancedVision: false,
    player,
    entities: [player, ...others],
  } as unknown as GameState;
}

const view = (over: Partial<View> = {}): View => ({
  left: 0,
  top: 0,
  width: 640,
  height: 480,
  offsetX: 0,
  offsetY: 0,
  worldW: W * 32,
  worldH: H * 32,
  wraps: false,
  centerX: 320,
  centerY: 240,
  ...over,
});

const tower = (x: number, y: number): BuildingPlacement => ({
  id: `tower-${x}-${y}`,
  blueprint: "tower",
  rotation: 0,
  x,
  y,
  version: 1,
});

/** Plane indices of a placement's solid footprint cells. */
const footprint = (placement: BuildingPlacement): number[] =>
  buildingCells(placement, W, H)
    .filter((cell) => cell.solid)
    .map((cell) => cell.x + cell.y * W);

const sprites = (c: Container) =>
  c.children.filter((child): child is Sprite => child instanceof Sprite);

describe("placed building rendering", () => {
  it("draws only the tower panels that reach the viewport", () => {
    const art = buildingArt("tower", 0);
    // Base far below the 480px view; only the top strips can be seen.
    const r = harness();
    const placement = tower(5, 30);
    r.renderPlacedBuildings(stateWith([placement]), view(), 0, undefined);
    const drawn = sprites(r.entityContainer);
    const imageTop = 30 * 32 + art.bottom - art.height;
    const expected = art.panels.filter(
      (p) => imageTop + p.top < 480 && imageTop + p.top + p.h > 0,
    );
    expect(drawn.length).toBe(expected.length);
    expect(drawn.length).toBeLessThan(art.panels.length);
    for (const sprite of drawn) {
      expect(sprite.zIndex).toBeGreaterThanOrEqual(30 * 32 + art.bottom);
      expect(sprite.zIndex).toBeLessThan(30 * 32 + art.bottom + 0.01);
      expect(sprite.x).toBe(5 * 32 + art.left);
    }
  });

  it("fades while the player stands behind it and restores alpha on reuse", () => {
    const art = buildingArt("tower", 0);
    const placement = tower(5, 12);
    const centerX = 5 * 32 + art.left + art.width / 2;
    const r = harness();
    const behind = stateWith([placement], {
      player: { worldX: centerX, worldY: 12 * 32 + art.bottom - 48 },
    });
    r.renderPlacedBuildings(behind, view(), 0, undefined);
    const faded = sprites(r.entityContainer);
    expect(faded.length).toBeGreaterThan(0);
    expect(faded.every((s) => Math.abs(s.alpha - 0.38) < 1e-6)).toBe(true);

    r.destroyFrameChildren(r.entityContainer);
    expect(r.spritePool.every((s) => s.alpha === 1)).toBe(true);

    const front = stateWith([placement], {
      player: { worldX: centerX, worldY: 12 * 32 + art.bottom + 32 },
    });
    r.renderPlacedBuildings(front, view(), 16, undefined);
    expect(sprites(r.entityContainer).every((s) => s.alpha === 1)).toBe(true);
  });

  it("eases the fade instead of snapping when motion is allowed", () => {
    const art = buildingArt("tower", 0);
    const placement = tower(5, 12);
    const centerX = 5 * 32 + art.left + art.width / 2;
    const r = harness(false);
    const behind = stateWith([placement], {
      player: { worldX: centerX, worldY: 12 * 32 + art.bottom - 48 },
    });
    r.renderPlacedBuildings(behind, view(), 0, undefined);
    r.destroyFrameChildren(r.entityContainer);
    r.renderPlacedBuildings(behind, view(), 30, undefined);
    const alpha = sprites(r.entityContainer)[0].alpha;
    expect(alpha).toBeLessThan(1);
    expect(alpha).toBeGreaterThan(0.38);
  });

  it("never fades for an actor the player cannot see", () => {
    const art = buildingArt("tower", 0);
    const placement = tower(5, 12);
    const solid = footprint(placement);
    const centerX = 5 * 32 + art.left + art.width / 2;
    // Well above the footprint but inside the tall image, on an unseen tile.
    const hiddenY = 12 * 32 + art.bottom - 320;
    expect(solid).not.toContain(
      Math.floor(centerX / 32) + Math.floor(hiddenY / 32) * W,
    );
    const r = harness();
    const state = stateWith([placement], {
      fov: true,
      explored: solid,
      visible: solid,
      player: { worldX: 40 * 32, worldY: 40 * 32 },
      others: [
        {
          id: "m1",
          kind: EntityKind.MONSTER,
          worldX: centerX,
          worldY: hiddenY,
        },
      ],
    });
    r.renderPlacedBuildings(state, view(), 0, undefined);
    const drawn = sprites(r.entityContainer);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((s) => s.alpha === 1)).toBe(true);
  });

  it("skips unrevealed buildings and dims remembered ones", () => {
    const placement = tower(5, 12);
    const r = harness();
    r.renderPlacedBuildings(
      stateWith([placement], { fov: true }),
      view(),
      0,
      undefined,
    );
    expect(sprites(r.entityContainer)).toHaveLength(0);
    const cells = footprint(placement);
    r.renderPlacedBuildings(
      stateWith([placement], {
        fov: true,
        explored: cells,
        player: { worldX: 40 * 32, worldY: 40 * 32 },
      }),
      view(),
      0,
      undefined,
    );
    const drawn = sprites(r.entityContainer);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((s) => Math.abs(s.alpha - 0.45) < 1e-6)).toBe(true);
  });

  it("draws the wrapped copy on the camera's side of the seam", () => {
    const art = buildingArt("cedar", 0);
    const placement: BuildingPlacement = {
      id: "cedar",
      blueprint: "cedar",
      rotation: 0,
      x: W - 1,
      y: 10,
      version: 1,
    };
    const r = harness();
    r.renderPlacedBuildings(
      stateWith([placement], { player: { worldX: 200, worldY: 200 } }),
      view({ left: -100, wraps: true, offsetX: 100, centerX: 220 }),
      0,
      undefined,
    );
    const drawn = sprites(r.entityContainer);
    expect(drawn.length).toBe(art.panels.length);
    expect(drawn[0].x).toBe(100 + (W - 1) * 32 + art.left - W * 32);
  });
});

describe("construction preview", () => {
  it("adds a tinted grid, hatching, and a faint ghost", () => {
    const r = harness();
    const preview: BuildingPreview = {
      blueprint: "shed",
      rotation: 0,
      x: 4,
      y: 6,
      cells: [
        { x: 4, y: 6 },
        { x: 5, y: 6, reason: "blocked" },
      ],
      reason: "blocked",
    };
    r.renderBuildingPreview(preview, view());
    const graphics = r.entityContainer.children.filter(
      (c) => c instanceof Graphics,
    );
    expect(graphics).toHaveLength(2);
    const ghosts = sprites(r.entityContainer);
    expect(ghosts.length).toBe(buildingArt("shed", 0).panels.length);
    expect(ghosts.every((g) => g.alpha === 0.35)).toBe(true);
    r.destroyFrameChildren(r.entityContainer);
    expect(
      r.spritePool.every((s) => s.alpha === 1 && s.tint === 0xffffff),
    ).toBe(true);
  });
});
