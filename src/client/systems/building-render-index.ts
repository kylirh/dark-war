/**
 * Pure (Pixi-free) culling and depth helpers for placed construction art.
 *
 * Placed buildings can be arbitrarily tall, so the renderer cannot find them by
 * walking the tile window: a building whose base row sits well below the
 * camera can still paint its roof into view. This index buckets every placement
 * by its VISUAL bounds (the full image rectangle, not the footprint) so the
 * renderer only touches placements whose pixels can reach the viewport. On the
 * toroidal outside world the same query also yields the wrapped copies that
 * straddle the seam, each reported exactly once.
 */

/** One horizontal strip of a building image inside the construction atlas. */
export interface BuildingArtPanel {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Destination offset of the strip from the image top, in px. */
  top: number;
}

/** Pixel layout of a blueprint's art relative to the anchor tile top-left. */
export interface BuildingArtLayout {
  width: number;
  height: number;
  left: number;
  bottom: number;
  panels: readonly BuildingArtPanel[];
}

/** The placement fields this index needs (structurally `BuildingPlacement`). */
export interface BuildingPlacementLike {
  id: string;
  blueprint: string;
  rotation: number;
  x: number;
  y: number;
}

export interface BuildingCellLike {
  x: number;
  y: number;
  solid: boolean;
}

/** The plane fields the index watches to know when to rebuild. */
export interface BuildingPlaneLike {
  buildings: ReadonlyMap<string, BuildingPlacementLike>;
  buildingRevision: number;
  buildingSnapshot?: readonly BuildingPlacementLike[];
}

export interface BuildingRenderEntry {
  placement: BuildingPlacementLike;
  art: BuildingArtLayout;
  /** Unwrapped image bounds in world px. */
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Depth line (world px): the building's base row. */
  depthY: number;
  /** Plane indices of the footprint cells that gate FOV reveal/visibility. */
  cellIndices: readonly number[];
  /** Deterministic sub-pixel depth tie-break in [0, 0.01). */
  tieBreak: number;
  /** Per-query dedupe stamp. */
  seenStamp: number;
}

/** One drawable copy of a building, shifted onto the camera's side of a seam. */
export interface BuildingRenderInstance {
  entry: BuildingRenderEntry;
  shiftX: number;
  shiftY: number;
}

const CHUNK_KEY_BIAS = 1 << 15;

function chunkKey(cx: number, cy: number): number {
  return (cx + CHUNK_KEY_BIAS) * 65536 + (cy + CHUNK_KEY_BIAS);
}

/**
 * Spatial index of placed building art keyed by visual bounds.
 * Rebuilt only when the plane object or its `buildingRevision` changes.
 */
export class BuildingRenderIndex {
  private readonly chunks = new Map<number, BuildingRenderEntry[]>();
  private entries: BuildingRenderEntry[] = [];
  private identity: object | null = null;
  private revision = Number.NaN;
  private mapWidth = 0;
  private mapHeight = 0;
  private minLeft = 0;
  private maxRight = 0;
  private minTop = 0;
  private maxBottom = 0;
  private stamp = 0;

  constructor(
    private readonly tileW: number = 32,
    private readonly tileH: number = 32,
    private readonly chunkPx: number = 256,
  ) {}

  /** Number of indexed placements. */
  get size(): number {
    return this.entries.length;
  }

  /**
   * Rebuild when the plane identity, revision, or dimensions changed.
   * Returns true when a rebuild happened.
   */
  sync(
    plane: BuildingPlaneLike | null | undefined,
    mapWidth: number,
    mapHeight: number,
    artFor: (blueprint: string, rotation: number) => BuildingArtLayout,
    cellsFor: (
      placement: BuildingPlacementLike,
      width: number,
      height: number,
    ) => readonly BuildingCellLike[],
  ): boolean {
    const source = plane ?? null;
    const revision = source?.buildingRevision ?? 0;
    // Hydration creates a fresh plane for every LAN frame. The unchanged
    // immutable list still identifies the same set of render bounds.
    const identity = source?.buildingSnapshot ?? source;
    if (
      identity === this.identity &&
      revision === this.revision &&
      mapWidth === this.mapWidth &&
      mapHeight === this.mapHeight
    ) {
      return false;
    }
    this.identity = identity;
    this.revision = revision;
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.chunks.clear();
    this.entries = [];
    if (!source || source.buildings.size === 0) return true;

    const placements = [...source.buildings.values()].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    this.minLeft = Infinity;
    this.maxRight = -Infinity;
    this.minTop = Infinity;
    this.maxBottom = -Infinity;
    placements.forEach((placement, rank) => {
      const art = artFor(placement.blueprint, placement.rotation);
      const left = placement.x * this.tileW + art.left;
      const depthY = placement.y * this.tileH + art.bottom;
      const top = depthY - art.height;
      const cells = cellsFor(placement, mapWidth, mapHeight);
      const solid = cells.filter((cell) => cell.solid);
      const gate = solid.length > 0 ? solid : cells;
      const entry: BuildingRenderEntry = {
        placement,
        art,
        left,
        top,
        right: left + art.width,
        bottom: depthY,
        depthY,
        cellIndices: gate.map((cell) => cell.x + cell.y * mapWidth),
        tieBreak: (rank / (placements.length + 1)) * 0.01,
        seenStamp: 0,
      };
      this.entries.push(entry);
      this.minLeft = Math.min(this.minLeft, entry.left);
      this.maxRight = Math.max(this.maxRight, entry.right);
      this.minTop = Math.min(this.minTop, entry.top);
      this.maxBottom = Math.max(this.maxBottom, entry.bottom);
      const cx0 = Math.floor(entry.left / this.chunkPx);
      const cx1 = Math.floor((entry.right - 1) / this.chunkPx);
      const cy0 = Math.floor(entry.top / this.chunkPx);
      const cy1 = Math.floor((entry.bottom - 1) / this.chunkPx);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const key = chunkKey(cx, cy);
          let bucket = this.chunks.get(key);
          if (!bucket) {
            bucket = [];
            this.chunks.set(key, bucket);
          }
          bucket.push(entry);
        }
      }
    });
    return true;
  }

  /**
   * Collect every placement copy whose visual bounds intersect the view rect
   * (world px). `wraps` enables toroidal copies at multiples of the world
   * size. Results are sorted by base depth then tie-break, so insertion order
   * is stable frame to frame.
   */
  query(
    viewLeft: number,
    viewTop: number,
    viewW: number,
    viewH: number,
    worldW: number,
    worldH: number,
    wraps: boolean,
    out: BuildingRenderInstance[] = [],
  ): BuildingRenderInstance[] {
    out.length = 0;
    if (this.entries.length === 0 || viewW <= 0 || viewH <= 0) return out;
    const viewRight = viewLeft + viewW;
    const viewBottom = viewTop + viewH;
    const [sx0, sx1] = wraps
      ? shiftRange(viewLeft, viewRight, this.minLeft, this.maxRight, worldW)
      : [0, 0];
    const [sy0, sy1] = wraps
      ? shiftRange(viewTop, viewBottom, this.minTop, this.maxBottom, worldH)
      : [0, 0];

    for (let sy = sy0; sy <= sy1; sy++) {
      for (let sx = sx0; sx <= sx1; sx++) {
        const shiftX = sx * worldW;
        const shiftY = sy * worldH;
        const left = viewLeft - shiftX;
        const right = viewRight - shiftX;
        const top = viewTop - shiftY;
        const bottom = viewBottom - shiftY;
        const stamp = ++this.stamp;
        const cx0 = Math.floor(left / this.chunkPx);
        const cx1 = Math.floor((right - 1e-6) / this.chunkPx);
        const cy0 = Math.floor(top / this.chunkPx);
        const cy1 = Math.floor((bottom - 1e-6) / this.chunkPx);
        for (let cy = cy0; cy <= cy1; cy++) {
          for (let cx = cx0; cx <= cx1; cx++) {
            const bucket = this.chunks.get(chunkKey(cx, cy));
            if (!bucket) continue;
            for (const entry of bucket) {
              if (entry.seenStamp === stamp) continue;
              entry.seenStamp = stamp;
              if (
                entry.right <= left ||
                entry.left >= right ||
                entry.bottom <= top ||
                entry.top >= bottom
              ) {
                continue;
              }
              out.push({ entry, shiftX, shiftY });
            }
          }
        }
      }
    }
    out.sort(
      (a, b) =>
        a.entry.depthY + a.shiftY - (b.entry.depthY + b.shiftY) ||
        a.entry.tieBreak - b.entry.tieBreak ||
        a.shiftX - b.shiftX,
    );
    return out;
  }
}

/** Integer shift range whose copies of [minA, maxB) can overlap [lo, hi). */
function shiftRange(
  lo: number,
  hi: number,
  minA: number,
  maxB: number,
  span: number,
): [number, number] {
  if (span <= 0) return [0, 0];
  return [
    Math.floor((lo - maxB) / span) + 1,
    Math.ceil((hi - minA) / span) - 1,
  ];
}

/** Panels whose destination rows intersect [viewTop, viewBottom). */
export function visibleBuildingPanels(
  art: BuildingArtLayout,
  imageTop: number,
  viewTop: number,
  viewBottom: number,
): BuildingArtPanel[] {
  const panels: BuildingArtPanel[] = [];
  // Panels are non-overlapping and top-ordered. Seek to the first strip
  // intersecting the view even when thousands of floors lie above it.
  let start = 0,
    end = art.panels.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    const panel = art.panels[middle];
    if (imageTop + panel.top + panel.h <= viewTop) start = middle + 1;
    else end = middle;
  }
  for (let i = start; i < art.panels.length; i++) {
    const panel = art.panels[i];
    if (imageTop + panel.top >= viewBottom) break;
    panels.push(panel);
  }
  return panels;
}

/** Screen-independent actor silhouette used for occlusion fading. */
export interface OcclusionActor {
  /** Horizontal centre (world px, already on the camera's wrapped image). */
  x: number;
  /** Feet line (world px, same image space). */
  feetY: number;
  halfWidth: number;
  height: number;
}

/**
 * True when an actor stands behind (north of) a building's base line and its
 * silhouette overlaps the building image, so the building should fade.
 */
export function buildingOccludesActor(
  imageLeft: number,
  imageTop: number,
  imageRight: number,
  depthY: number,
  actor: OcclusionActor,
): boolean {
  if (actor.feetY > depthY) return false;
  const actorTop = actor.feetY - actor.height;
  return (
    actor.x + actor.halfWidth > imageLeft &&
    actor.x - actor.halfWidth < imageRight &&
    actor.feetY > imageTop &&
    actorTop < depthY
  );
}

/** Minimal frame fields needed to bound legacy billboard overhang. */
export interface LegacyFrameExtent {
  renderWidth?: number;
  renderHeight?: number;
  anchorX?: number;
  anchorY?: number;
  yOffset?: number;
}

export interface TileWindowPadding {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Tile-window padding (in tiles, minimum 1) required so legacy billboard
 * sprites anchored at a tile's bottom-centre are never clipped by culling at
 * the window edge. Derived from the actual frame table rather than guessed.
 */
export function legacyTileWindowPadding(
  frames: Iterable<LegacyFrameExtent>,
  tileW: number = 32,
  tileH: number = 32,
): TileWindowPadding {
  let maxRightOverhang = 0;
  let maxLeftOverhang = 0;
  let maxRise = 0;
  let maxDrop = 0;
  for (const frame of frames) {
    const anchorX = frame.anchorX ?? 0.5;
    const anchorY = frame.anchorY ?? 1;
    // Flat frames draw from the tile top-left and are one tile in size.
    if (anchorX === 0 && anchorY === 0) continue;
    const width = frame.renderWidth ?? tileW;
    const height = frame.renderHeight ?? tileH;
    const minX = tileW / 2 - width * anchorX;
    const minY = tileH + (frame.yOffset ?? 0) - height * anchorY;
    maxRightOverhang = Math.max(maxRightOverhang, minX + width - tileW);
    maxLeftOverhang = Math.max(maxLeftOverhang, -minX);
    maxRise = Math.max(maxRise, -minY);
    maxDrop = Math.max(maxDrop, minY + height - tileH);
  }
  return {
    // Sprites overhanging to the right live in columns left of the window.
    left: Math.max(1, Math.ceil(maxRightOverhang / tileW)),
    right: Math.max(1, Math.ceil(maxLeftOverhang / tileW)),
    // Sprites rising above their tile live in rows below the window.
    top: Math.max(1, Math.ceil(maxDrop / tileH)),
    bottom: Math.max(1, Math.ceil(maxRise / tileH)),
  };
}
