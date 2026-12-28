/**
 * Chooses where a floating HUD panel sits so it never covers the local player.
 *
 * Each panel lists its anchors in order of preference, with its designed home
 * first. All geometry is in client pixels and free of DOM access, so placement
 * stays testable without a browser.
 */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface PanelAnchor {
  side: "left" | "center" | "right";
  edge: "top" | "middle" | "bottom";
}

export interface PanelPlacement {
  /** Index into the panel's anchors. */
  anchor: number;
  /** Distance from the anchor edge, or 0 for a vertically centered panel. */
  offset: number;
}

export interface PlacementContext {
  /** The area that floating panels share. */
  area: ScreenRect;
  player: ScreenRect;
  /** Visible HUD elements that already have their place this frame. */
  occupied: readonly ScreenRect[];
  /** Last pointer position, so a panel never lands under the player's aim. */
  pointer: ScreenPoint | null;
}

/** A widget moves away once it is closer to the player than this. */
export const ENTRY_CLEARANCE = 12;
/** A new position must be at least this clear, which prevents oscillation. */
export const RETURN_CLEARANCE = ENTRY_CLEARANCE + 8;
/** Space between stacked HUD elements. */
const PANEL_GAP = 8;

/** Return true when two screen-space rectangles overlap. */
export function screenRectsOverlap(
  first: ScreenRect,
  second: ScreenRect,
  padding: number = 0,
): boolean {
  return (
    first.left - padding < second.right &&
    first.right + padding > second.left &&
    first.top - padding < second.bottom &&
    first.bottom + padding > second.top
  );
}

/** Pick the best anchor for a panel, given the anchor it uses now. */
export function choosePanelPlacement(
  size: { width: number; height: number },
  margin: number,
  anchors: readonly PanelAnchor[],
  current: number,
  context: PlacementContext,
): PanelPlacement {
  const { player, pointer } = context;
  const candidates = anchors.map((anchor) =>
    placeAtAnchor(size, margin, anchor, context),
  );
  const isClear = (index: number, clearance: number): boolean =>
    !screenRectsOverlap(player, candidates[index].rect, clearance);
  // Go home when possible, otherwise stay put before trying anywhere new.
  const order = [...new Set([0, current, ...anchors.keys()])];
  const stayFirst = [...new Set([current, ...anchors.keys()])];

  const best =
    order.find(
      (index) =>
        candidates[index].fits &&
        isClear(
          index,
          index === current ? ENTRY_CLEARANCE : RETURN_CLEARANCE,
        ) &&
        (index === current ||
          pointer === null ||
          !containsPoint(candidates[index].rect, pointer)),
    ) ??
    // In a cramped window, uncovering the player matters more than overlap.
    stayFirst.find((index) =>
      isClear(index, index === current ? ENTRY_CLEARANCE : RETURN_CLEARANCE),
    ) ??
    stayFirst.find((index) => isClear(index, 0)) ??
    current;
  return { anchor: best, offset: candidates[best].offset };
}

/** Stack a panel inward from its edge until it clears the other elements. */
function placeAtAnchor(
  size: { width: number; height: number },
  margin: number,
  anchor: PanelAnchor,
  { area, occupied }: PlacementContext,
): { rect: ScreenRect; offset: number; fits: boolean } {
  const left = {
    left: area.left + margin,
    center: (area.left + area.right - size.width) / 2,
    right: area.right - margin - size.width,
  }[anchor.side];
  const rectAt = (top: number): ScreenRect => ({
    left,
    top,
    right: left + size.width,
    bottom: top + size.height,
  });

  if (anchor.edge === "middle") {
    const middle = (area.top + area.bottom - size.height) / 2;
    return { rect: rectAt(middle), offset: 0, fits: true };
  }

  const fromTop = anchor.edge === "top";
  const topFor = (offset: number): number =>
    fromTop ? area.top + offset : area.bottom - offset - size.height;
  let offset = margin;
  // Each pass clears at least one element, so this always settles.
  for (let pass = 0; pass < occupied.length; pass++) {
    const blocker = occupied.find((other) =>
      screenRectsOverlap(rectAt(topFor(offset)), other),
    );
    if (!blocker) break;
    offset =
      PANEL_GAP +
      (fromTop ? blocker.bottom - area.top : area.bottom - blocker.top);
  }

  const rect = rectAt(topFor(offset));
  const fits = rect.top >= area.top && rect.bottom <= area.bottom;
  if (fits) return { rect, offset, fits };
  // Overlapping another element is better than leaving the screen.
  return { rect: rectAt(topFor(margin)), offset: margin, fits };
}

function containsPoint(rect: ScreenRect, point: ScreenPoint): boolean {
  return (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  );
}
