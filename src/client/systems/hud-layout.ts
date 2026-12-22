/** Keeps health and inventory from obscuring the local player. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const TOP_HUD_CLEARANCE = 12;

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

  public constructor() {
    this.widgets = ["hp-overlay", "inventory-bar", "world-clock"].map((id) => {
      const element = document.getElementById(id);
      if (!element) throw new Error(`HUD element "${id}" not found`);
      return element;
    });
  }

  /** Move the top widgets to the lower edge while they would cover the player. */
  public update(playerRect: ScreenRect | null): void {
    for (const widget of this.widgets) widget.classList.remove("hud-bottom");
    if (!playerRect) return;

    const overlaps = this.widgets.some((widget) =>
      screenRectsOverlap(
        playerRect,
        widget.getBoundingClientRect(),
        TOP_HUD_CLEARANCE,
      ),
    );
    if (overlaps) {
      for (const widget of this.widgets) widget.classList.add("hud-bottom");
    }
  }
}
