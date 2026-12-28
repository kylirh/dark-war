/** Keeps the floating gameplay HUD from obscuring the local player. */
import {
  choosePanelPlacement,
  containsPoint,
  ENTRY_CLEARANCE,
  RETURN_CLEARANCE,
  screenRectsOverlap,
  type PanelAnchor,
  type PanelPlacement,
  type ScreenPoint,
  type ScreenRect,
} from "./hud-panel-placement";

interface FloatingPanel {
  id: string;
  /** Distance from the screen edges. Matches the panel's CSS home position. */
  margin: number;
  /** Preferred anchors. The first is the home position defined in CSS. */
  anchors: readonly PanelAnchor[];
}

/** Optional panels, placed in order so later ones make room for earlier ones. */
const FLOATING_PANELS: readonly FloatingPanel[] = [
  {
    id: "build-palette",
    margin: 8,
    anchors: [
      { side: "left", edge: "middle" },
      { side: "right", edge: "middle" },
    ],
  },
  {
    id: "world-map",
    margin: 12,
    anchors: [
      { side: "right", edge: "bottom" },
      { side: "right", edge: "top" },
      { side: "left", edge: "bottom" },
      { side: "left", edge: "top" },
    ],
  },
  {
    id: "critical-health",
    margin: 8,
    anchors: [
      { side: "right", edge: "middle" },
      { side: "left", edge: "middle" },
      { side: "center", edge: "top" },
      { side: "center", edge: "bottom" },
    ],
  },
  {
    id: "alert-overlay",
    margin: 16,
    anchors: [
      { side: "left", edge: "bottom" },
      { side: "left", edge: "top" },
      { side: "center", edge: "bottom" },
      { side: "center", edge: "top" },
      { side: "right", edge: "bottom" },
      { side: "right", edge: "top" },
    ],
  },
];

const WIDGET_IDS = ["hp-overlay", "inventory-bar", "world-clock"];
const INVENTORY_INDEX = WIDGET_IDS.indexOf("inventory-bar");

const HOME: PanelPlacement = { anchor: 0, offset: 0 };

/** Floating HUD placement for the gameplay canvas. */
export class HudLayout {
  private readonly widgets: HTMLElement[];
  private readonly gameArea: HTMLElement;
  private readonly placements = new Map<string, PanelPlacement>();

  private atBottom = false;
  private topBounds: readonly (ScreenRect | null)[] = [];
  private topBoundsKey = "";
  private pointer: ScreenPoint | null = null;
  /** Ancestry of each pressed or dragged element, which must not move. */
  private readonly pressedPaths = new Map<number, readonly EventTarget[]>();

  public constructor() {
    this.widgets = WIDGET_IDS.map((id) => {
      const element = document.getElementById(id);
      if (!element) throw new Error(`HUD element "${id}" not found`);
      return element;
    });
    const gameArea = document.querySelector<HTMLElement>(".game-area");
    if (!gameArea) throw new Error("HUD game area not found");
    this.gameArea = gameArea;

    window.addEventListener("pointermove", this.onPointerMove, {
      capture: true,
    });
    window.addEventListener("pointerdown", this.onPointerDown, {
      capture: true,
    });
    window.addEventListener("pointerup", this.onPointerRelease, {
      capture: true,
    });
    window.addEventListener("pointercancel", this.onPointerRelease, {
      capture: true,
    });
    window.addEventListener("pointerout", this.onPointerOut, { capture: true });
    window.addEventListener("blur", this.onBlur);
  }

  /** Restore the shared HUD elements and stop listening. */
  public dispose(): void {
    this.update(null);
    window.removeEventListener("pointermove", this.onPointerMove, {
      capture: true,
    });
    window.removeEventListener("pointerdown", this.onPointerDown, {
      capture: true,
    });
    window.removeEventListener("pointerup", this.onPointerRelease, {
      capture: true,
    });
    window.removeEventListener("pointercancel", this.onPointerRelease, {
      capture: true,
    });
    window.removeEventListener("pointerout", this.onPointerOut, {
      capture: true,
    });
    window.removeEventListener("blur", this.onBlur);
  }

  /** Move whatever would cover the player. Pass null to restore the layout. */
  public update(playerRect: ScreenRect | null): void {
    this.updateWidgets(playerRect);
    this.updatePanels(playerRect);
  }

  /** Move health, inventory and clock to the lower edge as one group. */
  private updateWidgets(playerRect: ScreenRect | null): void {
    if (playerRect && this.widgets.some((widget) => this.isPressed(widget))) {
      return;
    }
    const topBounds = playerRect ? this.measureTopBounds() : [];
    const clearance = this.atBottom ? RETURN_CLEARANCE : ENTRY_CLEARANCE;
    const covers = (bounds: ScreenRect | null, padding: number): boolean =>
      playerRect !== null &&
      bounds !== null &&
      screenRectsOverlap(playerRect, bounds, padding);

    let atBottom = topBounds.some((bounds) => covers(bounds, clearance));
    if (this.atBottom && !atBottom && this.pointer && playerRect) {
      // Do not bring the clickable inventory back under the player's aim.
      const inventory = topBounds[INVENTORY_INDEX];
      atBottom =
        inventory !== null &&
        containsPoint(inventory, this.pointer) &&
        !this.widgets.some((widget) =>
          covers(visibleBounds(widget), ENTRY_CLEARANCE),
        );
    }
    this.setAtBottom(atBottom);
  }

  /**
   * Bounds the widgets have, or would have, at the top edge. While they sit at
   * the bottom, the last measurement is reused until a size changes, because
   * moving them to measure forces a layout.
   */
  private measureTopBounds(): readonly (ScreenRect | null)[] {
    if (!this.atBottom) return this.widgets.map(visibleBounds);

    const area = this.gameArea.getBoundingClientRect();
    const key = [area, ...this.widgets.map(visibleBounds)]
      .map((bounds) =>
        bounds
          ? [bounds.left, bounds.right, bounds.bottom - bounds.top].join()
          : "",
      )
      .concat(String(area.top))
      .join("|");
    if (key !== this.topBoundsKey) {
      this.setAtBottom(false);
      this.topBounds = this.widgets.map(visibleBounds);
      this.setAtBottom(true);
      this.topBoundsKey = key;
    }
    return this.topBounds;
  }

  private setAtBottom(atBottom: boolean): void {
    if (this.atBottom === atBottom) return;
    this.atBottom = atBottom;
    for (const widget of this.widgets) {
      if (atBottom) widget.classList.add("hud-bottom");
      else widget.classList.remove("hud-bottom");
    }
  }

  private updatePanels(playerRect: ScreenRect | null): void {
    if (!playerRect) {
      for (const panel of FLOATING_PANELS) this.applyPlacement(panel, HOME);
      return;
    }

    const measured = FLOATING_PANELS.flatMap((panel) => {
      const element = document.getElementById(panel.id);
      const bounds = element && visibleBounds(element);
      if (!element || !bounds) {
        this.applyPlacement(panel, HOME);
        return [];
      }
      return [{ panel, bounds, pressed: this.isPressed(element) }];
    });
    // Pressed panels hold still, so every other panel works around them.
    const occupied = [
      ...this.widgets.map(visibleBounds),
      ...measured.map(({ pressed, bounds }) => (pressed ? bounds : null)),
    ].filter((bounds) => bounds !== null);
    const area = this.gameArea.getBoundingClientRect();

    for (const { panel, bounds, pressed } of measured) {
      if (pressed) continue;
      const { rect, ...placement } = choosePanelPlacement(
        {
          width: bounds.right - bounds.left,
          height: bounds.bottom - bounds.top,
        },
        panel.margin,
        panel.anchors,
        this.placements.get(panel.id)?.anchor ?? 0,
        { area, player: playerRect, occupied, pointer: this.pointer },
      );
      this.applyPlacement(panel, placement);
      occupied.push(rect);
    }
  }

  /** Write inline offsets only when they change. Home falls back to CSS. */
  private applyPlacement(
    panel: FloatingPanel,
    placement: PanelPlacement,
  ): void {
    const previous = this.placements.get(panel.id) ?? HOME;
    if (
      previous.anchor === placement.anchor &&
      previous.offset === placement.offset
    ) {
      return;
    }
    this.placements.set(panel.id, placement);
    const element = document.getElementById(panel.id);
    if (!element) return;

    const { side, edge } = panel.anchors[placement.anchor];
    const atHomeOffset =
      placement.offset === 0 || placement.offset === panel.margin;
    const { style } = element;
    if (placement.anchor === 0 && atHomeOffset) {
      style.left = style.right = style.top = style.bottom = "";
      style.marginInline = style.transform = "";
      return;
    }
    const margin = `${panel.margin}px`;
    style.left = side === "right" ? "auto" : margin;
    style.right = side === "left" ? "auto" : margin;
    // Equal insets with auto margins center a panel of known width.
    style.marginInline = side === "center" ? "auto" : "";
    // Centered panels use a CSS transform that would shift them at an edge.
    style.transform = edge === "middle" ? "" : "none";
    const offset = edge === "middle" ? "" : `${placement.offset}px`;
    style.top = edge === "bottom" ? "auto" : offset;
    style.bottom = edge === "top" ? "auto" : offset;
  }

  private isPressed(element: HTMLElement): boolean {
    return [...this.pressedPaths.values()].some((path) =>
      path.includes(element),
    );
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.pointer = { x: event.clientX, y: event.clientY };
    // The button was released where the page could not see it.
    if (event.buttons === 0) this.pressedPaths.delete(event.pointerId);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.pointer = { x: event.clientX, y: event.clientY };
    // Keep the path, because a panel may replace its children mid-press.
    this.pressedPaths.set(event.pointerId, event.composedPath());
  };

  private readonly onPointerRelease = (event: PointerEvent): void => {
    this.pressedPaths.delete(event.pointerId);
  };

  private readonly onPointerOut = (event: PointerEvent): void => {
    // No related target means the pointer left the page.
    if (event.relatedTarget === null) this.pointer = null;
  };

  private readonly onBlur = (): void => {
    this.pointer = null;
    this.pressedPaths.clear();
  };
}

/** Screen bounds of an element, or null when nothing of it is on screen. */
function visibleBounds(element: HTMLElement): ScreenRect | null {
  if (
    element.hidden ||
    element.checkVisibility?.({ checkVisibilityCSS: true }) === false
  ) {
    return null;
  }
  const bounds = element.getBoundingClientRect();
  return bounds.right > bounds.left && bounds.bottom > bounds.top
    ? bounds
    : null;
}
