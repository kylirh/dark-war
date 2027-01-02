/** Visual-bounds culling, wrap copies, and legacy padding for building art. */
import { describe, expect, it } from "vitest";
import {
  BuildingArtLayout,
  BuildingPlacementLike,
  BuildingRenderIndex,
  BuildingRenderInstance,
  buildingOccludesActor,
  legacyTileWindowPadding,
  visibleBuildingPanels,
} from "./building-render-index";
import { SPRITE_FRAMES } from "../../engine/config/sprites";

/** A 2×2-footprint tower whose image rises 160px above its base. */
const TOWER: BuildingArtLayout = {
  width: 64,
  height: 192,
  left: 0,
  bottom: 64,
  panels: [
    { x: 0, y: 0, w: 64, h: 64, top: 0 },
    { x: 0, y: 64, w: 64, h: 64, top: 64 },
    { x: 0, y: 128, w: 64, h: 64, top: 128 },
  ],
};

function plane(placements: BuildingPlacementLike[], revision = 1) {
  return {
    buildings: new Map(placements.map((p) => [p.id, p])),
    buildingRevision: revision,
  };
}

const footprint = (p: BuildingPlacementLike, width: number) => [
  { x: p.x, y: p.y, solid: true },
  { x: (p.x + 1) % width, y: p.y, solid: true },
  { x: p.x, y: p.y + 1, solid: false },
];

function build(placements: BuildingPlacementLike[], revision = 1) {
  const index = new BuildingRenderIndex();
  const source = plane(placements, revision);
  index.sync(source, 128, 72, () => TOWER, footprint);
  return { index, source };
}

const at = (id: string, x: number, y: number): BuildingPlacementLike => ({
  id,
  blueprint: "tower",
  rotation: 0,
  x,
  y,
});

const TILE_PX = 32;
const WORLD_W = 128 * TILE_PX;
const WORLD_H = 72 * TILE_PX;
const CHUNK_PX = 256;

interface VisualBox {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  depthY: number;
}

function visualBox(
  placement: BuildingPlacementLike,
  art: BuildingArtLayout,
): VisualBox {
  const left = placement.x * TILE_PX + art.left;
  const depthY = placement.y * TILE_PX + art.bottom;
  return {
    id: placement.id,
    left,
    top: depthY - art.height,
    right: left + art.width,
    bottom: depthY,
    depthY,
  };
}

function queryKeys(hits: readonly BuildingRenderInstance[]): string[] {
  return hits.map(
    (hit) => `${hit.entry.placement.id}:${hit.shiftX}:${hit.shiftY}`,
  );
}

/** Half-open [left, right) × [top, bottom) like BuildingRenderIndex.query. */
function overlapsView(
  left: number,
  top: number,
  right: number,
  bottom: number,
  viewLeft: number,
  viewTop: number,
  viewRight: number,
  viewBottom: number,
): boolean {
  return (
    right > viewLeft && left < viewRight && bottom > viewTop && top < viewBottom
  );
}

/**
 * Independent translated-rectangle oracle. Small views only need a few
 * integer wrap copies; ±2 spans the seams this suite pans across.
 */
function bruteForceKeys(
  boxes: readonly VisualBox[],
  viewLeft: number,
  viewTop: number,
  viewW: number,
  viewH: number,
  wraps: boolean,
): string[] {
  const viewRight = viewLeft + viewW;
  const viewBottom = viewTop + viewH;
  const rank = new Map(boxes.map((box, i) => [box.id, i]));
  const hits: {
    id: string;
    shiftX: number;
    shiftY: number;
    depthY: number;
    rank: number;
  }[] = [];
  const s0 = wraps ? -2 : 0;
  const s1 = wraps ? 2 : 0;
  for (const box of boxes) {
    for (let sy = s0; sy <= s1; sy++) {
      for (let sx = s0; sx <= s1; sx++) {
        const shiftX = sx * WORLD_W;
        const shiftY = sy * WORLD_H;
        if (
          !overlapsView(
            box.left + shiftX,
            box.top + shiftY,
            box.right + shiftX,
            box.bottom + shiftY,
            viewLeft,
            viewTop,
            viewRight,
            viewBottom,
          )
        ) {
          continue;
        }
        hits.push({
          id: box.id,
          shiftX,
          shiftY,
          depthY: box.depthY,
          rank: rank.get(box.id) ?? 0,
        });
      }
    }
  }
  hits.sort(
    (a, b) =>
      a.depthY + a.shiftY - (b.depthY + b.shiftY) ||
      a.rank - b.rank ||
      a.shiftX - b.shiftX,
  );
  return hits.map((hit) => `${hit.id}:${hit.shiftX}:${hit.shiftY}`);
}

function axisValues(from: number, to: number): number[] {
  const step = from <= to ? 1 : -1;
  const values: number[] = [];
  for (let value = from; step > 0 ? value <= to : value >= to; value += step) {
    values.push(value);
  }
  return values;
}

describe("BuildingRenderIndex", () => {
  it("reuses bounds across new LAN planes until the building list changes", () => {
    const snapshot = [at("seam", 127, 0)];
    const index = new BuildingRenderIndex();
    const sync = (buildingSnapshot: BuildingPlacementLike[]) =>
      index.sync(
        { ...plane(buildingSnapshot), buildingSnapshot },
        128,
        72,
        () => TOWER,
        footprint,
      );
    expect(sync(snapshot)).toBe(true);
    expect(sync(snapshot)).toBe(false);
    expect(sync([])).toBe(true);
    expect(index.size).toBe(0);
  });
  it("finds a tall building whose base is below the viewport", () => {
    // Base row at y=20 → depth 704, image top 512. View bottom is 600.
    const { index } = build([at("a", 10, 20)]);
    const hits = index.query(256, 0, 400, 600, 4096, 2304, false);
    expect(hits.map((h) => h.entry.placement.id)).toEqual(["a"]);
    expect(hits[0].entry.top).toBe(512);
    expect(hits[0].entry.depthY).toBe(704);
  });

  it("skips buildings whose visual bounds miss the view", () => {
    const { index } = build([at("a", 10, 40)]);
    expect(index.query(0, 0, 400, 600, 4096, 2304, false)).toHaveLength(0);
  });

  it("reports a building spanning several chunks only once", () => {
    const { index } = build([at("a", 7, 7)]);
    const hits = index.query(0, 0, 1024, 1024, 4096, 2304, false);
    expect(hits).toHaveLength(1);
  });

  it("yields the wrapped copy across the toroidal seam", () => {
    // Anchored at the far right column: x=127 → image spans 4064..4128.
    const { index } = build([at("seam", 127, 5)]);
    const worldW = 128 * 32;
    const hits = index.query(-200, 0, 400, 400, worldW, 72 * 32, true);
    const shifts = hits.map((h) => h.shiftX).sort((a, b) => a - b);
    expect(shifts).toEqual([-worldW]);
    // A view straddling the seam from the right sees the original image too.
    const both = index.query(3900, 0, 400, 400, worldW, 72 * 32, true);
    expect(both.map((h) => h.shiftX)).toEqual([0]);
  });

  it("wraps vertically for tall art rising past the top seam", () => {
    const { index } = build([at("top", 4, 1)]);
    const worldH = 72 * 32;
    // Image top = 1*32+64-192 = -96 → visible at the bottom of the world.
    const hits = index.query(0, worldH - 64, 400, 128, 4096, worldH, true);
    expect(hits.map((h) => h.shiftY)).toContain(worldH);
  });

  it("yields only the diagonal wrap copy at the bottom-left corner", () => {
    // Tower at (127, 1): image x 4064..4128, y -96..96.
    // Diagonal copy: x -32..32, y 2208..2400. Bottom-left views miss every
    // other copy.
    const { index } = build([at("corner", 127, 1)]);
    const worldW = 128 * 32;
    const worldH = 72 * 32;

    const hits = index.query(0, worldH - 32, 32, 32, worldW, worldH, true);
    expect(hits).toHaveLength(1);
    expect(hits[0].entry.placement.id).toBe("corner");
    expect(hits[0].shiftX).toBe(-worldW);
    expect(hits[0].shiftY).toBe(worldH);
    expect(
      index.query(0, worldH - 32, 32, 32, worldW, worldH, false),
    ).toHaveLength(0);

    const second = index.query(0, worldH - 48, 64, 48, worldW, worldH, true);
    expect(second).toHaveLength(1);
    expect(second[0].entry.placement.id).toBe("corner");
    expect(second[0].shiftX).toBe(-worldW);
    expect(second[0].shiftY).toBe(worldH);
    expect(
      index.query(0, worldH - 48, 64, 48, worldW, worldH, false),
    ).toHaveLength(0);

    expect(
      index.query(64, worldH - 32, 32, 32, worldW, worldH, true),
    ).toHaveLength(0);
  });

  it("sweeps seams and chunk edges at two zooms against a rectangle oracle", () => {
    const placements = [
      at("corner", 127, 1),
      at("east", 127, 30),
      at("north", 4, 1),
      at("equal-a", 8, 8),
      at("equal-b", 10, 8),
      at("span", 7, 7),
    ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const { index } = build(placements);
    const boxes = placements.map((placement) => visualBox(placement, TOWER));

    const diagonal = index.query(
      0,
      WORLD_H - 32,
      32,
      32,
      WORLD_W,
      WORLD_H,
      true,
    );
    expect(queryKeys(diagonal)).toEqual([`corner:${-WORLD_W}:${WORLD_H}`]);
    expect(bruteForceKeys(boxes, 0, WORLD_H - 32, 32, 32, true)).toEqual([
      `corner:${-WORLD_W}:${WORLD_H}`,
    ]);
    expect(
      index.query(0, WORLD_H - 32, 32, 32, WORLD_W, WORLD_H, false),
    ).toHaveLength(0);

    const equalHits = index.query(256, 160, 96, 64, WORLD_W, WORLD_H, false);
    expect(equalHits.map((hit) => hit.entry.placement.id)).toEqual([
      "span",
      "equal-a",
      "equal-b",
    ]);

    const assertFrame = (
      left: number,
      top: number,
      viewW: number,
      viewH: number,
      label: string,
    ): string[] => {
      const wrapHits = index.query(
        left,
        top,
        viewW,
        viewH,
        WORLD_W,
        WORLD_H,
        true,
      );
      const wrapKeys = queryKeys(wrapHits);
      expect(new Set(wrapKeys).size, `${label} unique`).toBe(wrapKeys.length);
      expect(
        queryKeys(index.query(left, top, viewW, viewH, WORLD_W, WORLD_H, true)),
        `${label} stable`,
      ).toEqual(wrapKeys);
      expect(wrapKeys, `${label} wrap oracle`).toEqual(
        bruteForceKeys(boxes, left, top, viewW, viewH, true),
      );

      const boundHits = index.query(
        left,
        top,
        viewW,
        viewH,
        WORLD_W,
        WORLD_H,
        false,
      );
      const boundKeys = queryKeys(boundHits);
      expect(new Set(boundKeys).size, `${label} bound unique`).toBe(
        boundKeys.length,
      );
      expect(
        queryKeys(
          index.query(left, top, viewW, viewH, WORLD_W, WORLD_H, false),
        ),
        `${label} bound stable`,
      ).toEqual(boundKeys);
      expect(boundKeys, `${label} bound oracle`).toEqual(
        bruteForceKeys(boxes, left, top, viewW, viewH, false),
      );
      expect(
        boundHits.every((hit) => hit.shiftX === 0 && hit.shiftY === 0),
        `${label} bound shifts`,
      ).toBe(true);
      return wrapKeys;
    };

    const runSweep = (
      axis: "x" | "y",
      from: number,
      to: number,
      fixed: number,
      viewW: number,
      viewH: number,
      label: string,
    ): void => {
      const values = axisValues(from, to);
      const seen = new Map<string, number[]>();
      values.forEach((value, frame) => {
        const left = axis === "x" ? value : fixed;
        const top = axis === "y" ? value : fixed;
        const keys = assertFrame(
          left,
          top,
          viewW,
          viewH,
          `${label} ${viewW}x${viewH} ${axis}=${value}`,
        );
        for (const key of keys) {
          const frames = seen.get(key);
          if (frames) frames.push(frame);
          else seen.set(key, [frame]);
        }
      });
      for (const [key, frames] of seen) {
        const first = frames[0];
        const last = frames[frames.length - 1];
        expect(frames, `${label} ${key} contiguous`).toEqual(
          axisValues(first, last),
        );
        if (first > 0) {
          const value = values[first - 1];
          const left = axis === "x" ? value : fixed;
          const top = axis === "y" ? value : fixed;
          expect(
            bruteForceKeys(boxes, left, top, viewW, viewH, true),
            `${label} ${key} entry`,
          ).not.toContain(key);
        }
        if (last < values.length - 1) {
          const value = values[last + 1];
          const left = axis === "x" ? value : fixed;
          const top = axis === "y" ? value : fixed;
          expect(
            bruteForceKeys(boxes, left, top, viewW, viewH, true),
            `${label} ${key} exit`,
          ).not.toContain(key);
        }
      }
    };

    const zooms: { w: number; h: number }[] = [
      { w: 32, h: 32 },
      { w: 96, h: 64 },
    ];
    const pad = 176;
    for (const zoom of zooms) {
      const viewW = zoom.w;
      const viewH = zoom.h;
      const hFrom = -viewW - pad;
      const hTo = viewW + pad;
      const hRightFrom = WORLD_W - viewW - pad;
      const hRightTo = WORLD_W + pad;
      const vFrom = -viewH - pad;
      const vTo = viewH + pad;
      const vBottomFrom = WORLD_H - viewH - pad;
      const vBottomTo = WORLD_H + pad;
      const chunkFromX = CHUNK_PX - viewW - pad;
      const chunkToX = CHUNK_PX + pad;
      const chunkFromY = CHUNK_PX - viewH - pad;
      const chunkToY = CHUNK_PX + pad;

      runSweep("x", hFrom, hTo, WORLD_H - viewH, viewW, viewH, "h-seam-left");
      runSweep(
        "x",
        hTo,
        hFrom,
        WORLD_H - viewH,
        viewW,
        viewH,
        "h-seam-left-rev",
      );
      runSweep("x", hRightFrom, hRightTo, 832, viewW, viewH, "h-seam-right");
      runSweep(
        "x",
        hRightTo,
        hRightFrom,
        832,
        viewW,
        viewH,
        "h-seam-right-rev",
      );
      runSweep("y", vFrom, vTo, 128, viewW, viewH, "v-seam-top");
      runSweep("y", vTo, vFrom, 128, viewW, viewH, "v-seam-top-rev");
      runSweep("y", vBottomFrom, vBottomTo, 0, viewW, viewH, "v-seam-bottom");
      runSweep(
        "y",
        vBottomTo,
        vBottomFrom,
        0,
        viewW,
        viewH,
        "v-seam-bottom-rev",
      );
      runSweep("x", chunkFromX, chunkToX, 160, viewW, viewH, "chunk-x");
      runSweep("x", chunkToX, chunkFromX, 160, viewW, viewH, "chunk-x-rev");
      runSweep("y", chunkFromY, chunkToY, 224, viewW, viewH, "chunk-y");
      runSweep("y", chunkToY, chunkFromY, 224, viewW, viewH, "chunk-y-rev");
    }
  });

  it("sorts stably by base depth with id tie-breaks", () => {
    const { index } = build([at("b", 2, 6), at("a", 6, 6), at("c", 4, 4)]);
    const hits = index.query(0, 0, 800, 800, 4096, 2304, false);
    expect(hits.map((h) => h.entry.placement.id)).toEqual(["c", "a", "b"]);
    expect(hits[1].entry.tieBreak).toBeLessThan(hits[2].entry.tieBreak);
  });

  it("rebuilds only on revision or plane identity change", () => {
    const { index, source } = build([at("a", 1, 1)]);
    expect(index.sync(source, 128, 72, () => TOWER, footprint)).toBe(false);
    source.buildings.set("b", at("b", 3, 3));
    source.buildingRevision += 1;
    expect(index.sync(source, 128, 72, () => TOWER, footprint)).toBe(true);
    expect(index.size).toBe(2);
    const recreated = plane([at("a", 1, 1)], source.buildingRevision);
    expect(index.sync(recreated, 128, 72, () => TOWER, footprint)).toBe(true);
    expect(index.size).toBe(1);
  });

  it("gates FOV on solid footprint cells only", () => {
    const { index } = build([at("a", 127, 3)]);
    const [hit] = index.query(3900, 0, 400, 400, 4096, 2304, false);
    expect(hit.entry.cellIndices).toEqual([127 + 3 * 128, 0 + 3 * 128]);
  });
});

describe("visibleBuildingPanels", () => {
  it("keeps only strips intersecting the view rows", () => {
    const panels = visibleBuildingPanels(TOWER, 100, 200, 300);
    expect(panels.map((p) => p.top)).toEqual([64, 128]);
  });
});

describe("buildingOccludesActor", () => {
  const actor = { x: 50, feetY: 600, halfWidth: 10, height: 40 };
  it("fades when the actor stands behind and overlaps the image", () => {
    expect(buildingOccludesActor(0, 500, 64, 650, actor)).toBe(true);
  });
  it("does not fade for actors in front of the base line", () => {
    expect(buildingOccludesActor(0, 500, 64, 590, actor)).toBe(false);
  });
  it("does not fade for actors beside the image", () => {
    expect(buildingOccludesActor(100, 500, 164, 650, actor)).toBe(false);
  });
});

describe("legacyTileWindowPadding", () => {
  it("derives the extra rows needed by 160px trees and workshops", () => {
    const padding = legacyTileWindowPadding(Object.values(SPRITE_FRAMES));
    expect(padding.bottom).toBe(4);
    expect(padding.left).toBeGreaterThanOrEqual(1);
    expect(padding.right).toBeGreaterThanOrEqual(1);
    expect(padding.top).toBe(1);
  });

  it("never drops below the one-tile baseline margin", () => {
    expect(legacyTileWindowPadding([])).toEqual({
      left: 1,
      right: 1,
      top: 1,
      bottom: 1,
    });
  });

  it("accounts for wide sprites overhanging neighbouring columns", () => {
    const padding = legacyTileWindowPadding([
      { renderWidth: 160, renderHeight: 32 },
    ]);
    expect(padding.left).toBe(2);
    expect(padding.right).toBe(2);
  });
});
