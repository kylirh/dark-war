/** Keeps health and inventory from obscuring the local player. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const TOP_HUD_CLEARANCE = 12;
const RETURN_CLEARANCE = TOP_HUD_CLEARANCE + 8;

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

/** Floating health and inventory placement for the gameplay canvas. */
export class HudLayout {
  private readonly widgets: HTMLElement[];

  private atBottom = false;

  public constructor() {
    this.widgets = ["hp-overlay", "inventory-bar", "world-clock"].map((id) => {
      const element = document.getElementById(id);
      if (!element) throw new Error(`HUD element "${id}" not found`);
      return element;
    });
  }

  /** Move the top widgets to the lower edge while they would cover the player. */
  public update(playerRect: ScreenRect | null): void {
    // Measure the current top layout even when the pair was moved last frame.
    if (this.atBottom) {
      for (const widget of this.widgets) widget.classList.remove("hud-bottom");
    }
    const clearance = this.atBottom ? RETURN_CLEARANCE : TOP_HUD_CLEARANCE;
    this.atBottom =
      playerRect !== null &&
      this.widgets.some((widget) => {
        if (
          widget.hidden ||
          widget.checkVisibility?.({ checkVisibilityCSS: true }) === false
        ) {
          return false;
        }
        const bounds = widget.getBoundingClientRect();
        return (
          bounds.right > bounds.left &&
          bounds.bottom > bounds.top &&
          screenRectsOverlap(playerRect, bounds, clearance)
        );
      });

    if (this.atBottom) {
      for (const widget of this.widgets) widget.classList.add("hud-bottom");
    }
  }
}
