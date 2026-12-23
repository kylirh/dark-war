/** Synthetic screen geometry for the floating gameplay HUD. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { HudLayout, type ScreenRect, screenRectsOverlap } from "./hud-layout";

describe("HUD layout geometry", () => {
  it("detects overlap with optional clearance", () => {
    const player = { left: 20, top: 20, right: 52, bottom: 52 };
    const overlay = { left: 52, top: 24, right: 120, bottom: 80 };

    expect(screenRectsOverlap(player, overlay)).toBe(false);
    expect(screenRectsOverlap(player, overlay, 1)).toBe(true);
  });
});

interface SyntheticWidget {
  bounds: ScreenRect;
  hidden: boolean;
  classList: Pick<DOMTokenList, "add" | "remove" | "contains">;
  getBoundingClientRect(): ScreenRect;
}

function widgetAt(left: number): SyntheticWidget {
  const classes = new Set<string>();
  const bounds = { left, right: left + 100, top: 10, bottom: 50 };
  return {
    bounds,
    hidden: false,
    classList: {
      add: (name: string): void => {
        classes.add(name);
      },
      remove: (name: string): void => {
        classes.delete(name);
      },
      contains: (name: string): boolean => classes.has(name),
    },
    getBoundingClientRect: (): typeof bounds =>
      classes.has("hud-bottom") ? { ...bounds, top: 550, bottom: 590 } : bounds,
  };
}

function setup(): {
  health: SyntheticWidget;
  inventory: SyntheticWidget;
  check(gap: number | null, bottom: boolean, left?: number): void;
} {
  const health = widgetAt(10);
  const inventory = widgetAt(300);
  const widgets = new Map([
    ["hp-overlay", health],
    ["inventory-bar", inventory],
    ["world-clock", widgetAt(700)],
  ]);
  vi.stubGlobal("document", {
    getElementById: (id: string): SyntheticWidget | undefined =>
      widgets.get(id),
    activeElement: inventory,
  });
  const layout = new HudLayout();

  function check(gap: number | null, bottom: boolean, left = 310): void {
    layout.update(
      gap === null
        ? null
        : { left, right: left + 32, top: 50 + gap, bottom: 82 + gap },
    );
    for (const widget of widgets.values()) {
      expect(widget.classList.contains("hud-bottom")).toBe(bottom);
    }
    expect(document.activeElement).toBe(inventory);
  }

  return { health, inventory, check };
}

describe("HudLayout placement", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("holds the widgets through rapid reversals at both thresholds", () => {
    const { check } = setup();
    check(12, false);
    check(11, true);
    check(12, true);
    check(11, true);
    check(19, true);
    check(20, false);
    check(19, false);
    check(11, true);
  });

  it("moves all three widgets when only the clock overlaps the player", () => {
    const { check } = setup();
    check(11, true, 710);
    check(19, true, 710);
    check(20, false, 710);
  });

  it("ignores hidden health while inventory remains active", () => {
    const { health, check } = setup();
    check(0, true, 20);
    health.hidden = true;
    check(0, false, 20);
    check(0, true);
  });

  it("ignores empty width and height even within clearance", () => {
    const { health, inventory, check } = setup();
    health.bounds.right = health.bounds.left;
    inventory.bounds.top = inventory.bounds.bottom;
    check(0, false, 10);
    check(0, false);
  });

  it("uses resized top bounds while placed at the bottom", () => {
    const { inventory, check } = setup();
    check(0, true);
    inventory.bounds.bottom = 80;
    check(49, true);
    inventory.bounds.left = 500;
    inventory.bounds.right = 600;
    check(0, false);
    check(0, true, 510);
  });

  it("clears placement and restores the entry threshold on reset", () => {
    const { check } = setup();
    check(0, true);
    check(null, false);
    check(15, false);
    check(11, true);
  });
});
