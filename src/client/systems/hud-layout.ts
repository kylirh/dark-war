/** Keeps the floating gameplay HUD from obscuring the local player. */
import {
  choosePanelPlacement,
  ENTRY_CLEARANCE,
  RETURN_CLEARANCE,
  screenRectsOverlap,
  type PanelAnchor,
  type PanelPlacement,
  type PlacementContext,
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

const HOME: PanelPlacement = { anchor: 0, offset: 0 };

/** Floating HUD placement for the gameplay canvas. */
export class HudLayout {
  private readonly widgets: HTMLElement[];
  private readonly gameArea: HTMLElement;
  private readonly placements = new Map<string, PanelPlacement>();

  private atBottom = false;
  private pointer: ScreenPoint | null = null;
  /** Ancestry of the element being pressed or dragged, which must not move. */
  private pressedPath: readonly EventTarget[] = [];

  public constructor() {
    this.widgets = ["hp-overlay", "inventory-bar", "world-clock"].map((id) => {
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
    window.addEventListener("blur", this.onPointerRelease);
  }

  /** Remove listeners when the game is replaced. */
  public dispose(): void {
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
    window.removeEventListener("blur", this.onPointerRelease);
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
    // Measure the current top layout even when the group was moved last frame.
    if (this.atBottom) {
      for (const widget of this.widgets) widget.classList.remove("hud-bottom");
    }
    const clearance = this.atBottom ? RETURN_CLEARANCE : ENTRY_CLEARANCE;
    this.atBottom =
      playerRect !== null &&
      this.widgets.some((widget) => {
        const bounds = visibleBounds(widget);
        return (
          bounds !== null && screenRectsOverlap(playerRect, bounds, clearance)
        );
      });

    if (this.atBottom) {
      for (const widget of this.widgets) widget.classList.add("hud-bottom");
    }
  }

  private updatePanels(playerRect: ScreenRect | null): void {
    const occupied = this.widgets
      .map(visibleBounds)
      .filter((bounds) => bounds !== null);
    const area = this.gameArea.getBoundingClientRect();

    for (const panel of FLOATING_PANELS) {
      const element = document.getElementById(panel.id);
      if (!element) continue;
      const bounds = visibleBounds(element);
      if (!playerRect || !bounds) {
        this.applyPlacement(element, panel, HOME);
        continue;
      }
      if (this.isPressed(element)) {
        occupied.push(bounds);
        continue;
      }

      const context: PlacementContext = {
        area,
        player: playerRect,
        occupied,
        pointer: this.pointer,
      };
      const placement = choosePanelPlacement(
        {
          width: bounds.right - bounds.left,
          height: bounds.bottom - bounds.top,
        },
        panel.margin,
        panel.anchors,
        this.placements.get(panel.id)?.anchor ?? 0,
        context,
      );
      this.applyPlacement(element, panel, placement);
      // Read the real position back, so later panels stack against the DOM.
      occupied.push(element.getBoundingClientRect());
    }
  }

  /** Write inline offsets only when they change. Home falls back to CSS. */
  private applyPlacement(
    element: HTMLElement,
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

    const { side, edge } = panel.anchors[placement.anchor];
    const atHomeOffset =
      placement.offset === 0 || placement.offset === panel.margin;
    const { style } = element;
    if (placement.anchor === 0 && atHomeOffset) {
      style.left = style.right = style.top = style.bottom = "";
      style.marginInline = "";
      return;
    }
    const margin = `${panel.margin}px`;
    style.left = side === "right" ? "auto" : margin;
    style.right = side === "left" ? "auto" : margin;
    // Equal insets with auto margins center a panel of known width.
    style.marginInline = side === "center" ? "auto" : "";
    if (edge === "middle") return;
    const offset = `${placement.offset}px`;
    style.top = edge === "top" ? offset : "auto";
    style.bottom = edge === "bottom" ? offset : "auto";
  }

  private isPressed(element: HTMLElement): boolean {
    return this.pressedPath.includes(element);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.pointer = { x: event.clientX, y: event.clientY };
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.pointer = { x: event.clientX, y: event.clientY };
    // Keep the path, because a panel may replace its children mid-press.
    this.pressedPath = event.composedPath();
  };

  private readonly onPointerRelease = (): void => {
    this.pressedPath = [];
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
