/** Synthetic screen geometry for the floating gameplay HUD. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { HudLayout } from "./hud-layout";
import {
  choosePanelPlacement,
  type PanelAnchor,
  type ScreenRect,
  screenRectsOverlap,
} from "./hud-panel-placement";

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
      classes.has("hud-bottom")
        ? { ...bounds, top: 540 + bounds.top - bounds.bottom, bottom: 540 }
        : bounds,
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
    querySelector: (): SyntheticWidget => widgetAt(0),
    activeElement: inventory,
  });
  vi.stubGlobal("window", new EventTarget());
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

const VIEW = { width: 1280, height: 720 };
/** The game area sits inside the window chrome. Tests use its coordinates. */
const FRAME = { left: 18, top: 64 };

/** Element whose bounds follow its inline offsets, like the real CSS does. */
class SyntheticPanel {
  public hidden = false;
  public visible = true;
  public readonly classes = new Set<string>();
  public readonly classList = {
    add: (name: string): unknown => this.classes.add(name),
    remove: (name: string): unknown => this.classes.delete(name),
  };
  public readonly style = {
    left: "",
    right: "",
    top: "",
    bottom: "",
    marginInline: "",
    transform: "",
  };

  public constructor(
    public width: number,
    public height: number,
    private readonly home: {
      left?: number;
      right?: number;
      top?: number;
      bottom?: number;
      centered?: boolean;
    },
  ) {}

  public checkVisibility(): boolean {
    return this.visible;
  }

  public getBoundingClientRect(): ScreenRect {
    const lowered = this.classes.has("hud-bottom");
    const read = (
      key: "left" | "right" | "top" | "bottom",
    ): number | undefined => {
      const value = this.style[key];
      if (value === "auto") return undefined;
      return value === "" ? this.home[key] : Number.parseFloat(value);
    };
    const left =
      this.style.marginInline === "auto" || this.home.centered
        ? (VIEW.width - this.width) / 2
        : (read("left") ?? VIEW.width - (read("right") ?? 0) - this.width);
    const top = lowered
      ? VIEW.height - 8 - this.height
      : (read("top") ??
        (read("bottom") === undefined
          ? (VIEW.height - this.height) / 2
          : VIEW.height - read("bottom")! - this.height));
    return {
      left: FRAME.left + left,
      top: FRAME.top + top,
      right: FRAME.left + left + this.width,
      bottom: FRAME.top + top + this.height,
    };
  }
}

function setupPanels(
  ids = ["critical-health", "build-palette", "world-map", "alert-overlay"],
) {
  const inventory = new SyntheticPanel(470, 62, { centered: true, top: 8 });
  const elements = new Map<string, SyntheticPanel>([
    ["hp-overlay", new SyntheticPanel(130, 20, { left: 12, top: 12 })],
    ["inventory-bar", inventory],
    ["world-clock", new SyntheticPanel(150, 44, { right: 12, top: 12 })],
  ]);
  const palette = new SyntheticPanel(244, 300, { left: 8 });
  const map = new SyntheticPanel(260, 196, { right: 12, bottom: 12 });
  // Six alert lines.
  const alerts = new SyntheticPanel(320, 128, { left: 16, bottom: 16 });
  const critical = new SyntheticPanel(130, 26, { right: 8 });
  const optional = {
    "critical-health": critical,
    "build-palette": palette,
    "world-map": map,
    "alert-overlay": alerts,
  };
  for (const [id, panel] of Object.entries(optional)) {
    if (ids.includes(id)) elements.set(id, panel);
  }
  const events = new EventTarget();
  vi.stubGlobal("window", events);
  vi.stubGlobal("document", {
    getElementById: (id: string) => elements.get(id) ?? null,
    querySelector: () => ({
      getBoundingClientRect: (): ScreenRect => ({
        left: FRAME.left,
        top: FRAME.top,
        right: FRAME.left + VIEW.width,
        bottom: FRAME.top + VIEW.height,
      }),
    }),
  });
  const layout = new HudLayout();
  const playerAt = (x: number, y: number): ScreenRect => ({
    left: FRAME.left + x - 32,
    top: FRAME.top + y - 32,
    right: FRAME.left + x + 32,
    bottom: FRAME.top + y + 32,
  });
  const visible = (): SyntheticPanel[] =>
    [critical, palette, map, alerts].filter(
      (panel) => !panel.hidden && [...elements.values()].includes(panel),
    );
  function fire(
    type: string,
    x: number,
    y: number,
    path: unknown[] = [],
    init: object = {},
  ) {
    const event = Object.assign(new Event(type), {
      clientX: FRAME.left + x,
      clientY: FRAME.top + y,
      pointerId: 1,
      buttons: type === "pointerdown" ? 1 : 0,
      relatedTarget: null,
      ...init,
    });
    event.composedPath = () => path as EventTarget[];
    events.dispatchEvent(event);
  }
  return {
    layout,
    elements,
    inventory,
    critical,
    palette,
    map,
    alerts,
    playerAt,
    visible,
    fire,
    move: (x: number, y: number) => layout.update(playerAt(x, y)),
  };
}

describe("HudLayout floating panels", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    VIEW.width = 1280;
    VIEW.height = 720;
  });

  it.each([
    ["wide", 1280, 720],
    ["laptop", 1024, 700],
  ])(
    "keeps every panel off the player across a %s window",
    (_, width, height) => {
      VIEW.width = width;
      VIEW.height = height;
      const { move, playerAt, visible } = setupPanels();
      for (let y = 32; y <= height - 32; y += 16) {
        for (let x = 32; x <= width - 32; x += 16) {
          move(x, y);
          for (const panel of visible()) {
            const bounds = panel.getBoundingClientRect();
            expect(screenRectsOverlap(playerAt(x, y), bounds)).toBe(false);
            expect(bounds.top).toBeGreaterThanOrEqual(FRAME.top);
            expect(bounds.bottom).toBeLessThanOrEqual(FRAME.top + height);
          }
        }
      }
    },
  );

  it("never stacks the map and alerts on each other", () => {
    const { move, map, alerts } = setupPanels(["world-map", "alert-overlay"]);
    for (let y = 32; y <= 688; y += 16) {
      for (let x = 32; x <= 1248; x += 16) {
        move(x, y);
        expect(
          screenRectsOverlap(
            map.getBoundingClientRect(),
            alerts.getBoundingClientRect(),
          ),
        ).toBe(false);
      }
    }
  });

  it("does not oscillate during rapid reversals near a threshold", () => {
    const { move, map } = setupPanels();
    const edge = map.getBoundingClientRect().left - FRAME.left - 32;
    move(edge - 13, 600);
    expect(map.style.top).toBe("");
    move(edge - 11, 600);
    const moved = map.style.top;
    expect(moved).not.toBe("");
    for (let step = 0; step < 10; step++) {
      move(edge - (step % 2 ? 11 : 19), 600);
      expect(map.style.top).toBe(moved);
    }
    move(edge - 20, 600);
    expect(map.style.top).toBe("");
  });

  it("settles in one frame for a still player", () => {
    const { move, visible } = setupPanels();
    const styles = () => JSON.stringify(visible().map((panel) => panel.style));
    for (let y = 32; y <= 688; y += 32) {
      for (let x = 32; x <= 1248; x += 32) {
        move(x, y);
        const settled = styles();
        move(x, y);
        expect(styles()).toBe(settled);
      }
    }
  });

  it("works with missing, hidden and empty panels", () => {
    expect(() => setupPanels([]).move(40, 680)).not.toThrow();

    const { move, map, alerts } = setupPanels();
    move(1200, 650);
    expect(map.style.top).not.toBe("");
    map.hidden = true;
    move(1200, 650);
    expect(map.style.top).toBe("");

    move(60, 650);
    expect(alerts.style.top).not.toBe("");
    alerts.height = 0;
    move(60, 650);
    expect(alerts.style.top).toBe("");
  });

  it("restores every home position when there is no player", () => {
    const { layout, move, visible } = setupPanels();
    move(60, 400);
    move(1200, 650);
    layout.update(null);
    for (const panel of visible()) {
      expect(Object.values(panel.style)).toEqual(["", "", "", "", "", ""]);
    }
  });

  it("does not move a panel while it is pressed", () => {
    const { move, map, fire } = setupPanels();
    fire("pointerdown", 1150, 600, [map]);
    move(1200, 650);
    expect(map.style.top).toBe("");
    fire("pointerup", 400, 300);
    move(1200, 650);
    expect(map.style.top).not.toBe("");
  });

  it("does not move a panel under the pointer", () => {
    const { move, map, fire } = setupPanels();
    // Aiming at the upper right, where the map would otherwise go.
    fire("pointermove", 1150, 150);
    move(1200, 650);
    expect(map.style.left).toBe("12px");
    // Aiming at the empty home corner keeps the map away from it.
    fire("pointermove", 1150, 600);
    move(700, 400);
    expect(map.style.left).toBe("12px");
    fire("pointermove", 700, 300);
    move(700, 400);
    expect(map.style.left).toBe("");
  });

  it("follows a resized window", () => {
    const { move, map, playerAt } = setupPanels();
    move(800, 600);
    expect(map.style.top).toBe("");
    VIEW.width = 860;
    move(800, 600);
    expect(
      screenRectsOverlap(playerAt(800, 600), map.getBoundingClientRect()),
    ).toBe(false);
  });

  it("stops listening once disposed", () => {
    const { layout, move, map, fire } = setupPanels();
    layout.dispose();
    fire("pointerdown", 1150, 600, [map]);
    move(1200, 650);
    expect(map.style.top).not.toBe("");
  });

  it("keeps lowered widgets and panels off each other", () => {
    const { move, inventory, elements, visible } = setupPanels([
      "world-map",
      "alert-overlay",
    ]);
    move(640, 40);
    expect(inventory.classes.has("hud-bottom")).toBe(true);
    const all = [...elements.values()];
    for (const panel of visible()) {
      for (const other of all) {
        if (other === panel) continue;
        expect(
          screenRectsOverlap(
            panel.getBoundingClientRect(),
            other.getBoundingClientRect(),
          ),
        ).toBe(false);
      }
    }
  });

  it("moves the health warning off an open palette", () => {
    const { move, critical, palette } = setupPanels();
    // The palette flips to the right, where the warning normally sits.
    move(60, 360);
    expect(palette.style.right).toBe("8px");
    expect(critical.style.transform).toBe("none");
    expect(
      screenRectsOverlap(
        critical.getBoundingClientRect(),
        palette.getBoundingClientRect(),
      ),
    ).toBe(false);
  });

  it("restores the shared elements when disposed", () => {
    const { layout, move, elements, map, alerts } = setupPanels();
    move(640, 40);
    layout.dispose();
    for (const element of elements.values()) {
      expect(element.classes.size).toBe(0);
    }
    const next = new HudLayout();
    next.update({ left: 1200, top: 660, right: 1264, bottom: 724 });
    expect(map.style.top).not.toBe("");
    next.dispose();
    for (const panel of [map, alerts]) {
      expect(Object.values(panel.style)).toEqual(["", "", "", "", "", ""]);
    }
  });

  it("holds the widgets while an inventory item is dragged", () => {
    const { move, inventory, fire } = setupPanels();
    fire("pointerdown", 640, 40, [inventory]);
    move(640, 40);
    expect(inventory.classes.has("hud-bottom")).toBe(false);
    // Another finger lifting does not end the drag.
    fire("pointerup", 200, 300, [], { pointerId: 2 });
    move(640, 40);
    expect(inventory.classes.has("hud-bottom")).toBe(false);
    // A release outside the window shows up as a move with no buttons.
    fire("pointermove", 600, 300);
    move(640, 40);
    expect(inventory.classes.has("hud-bottom")).toBe(true);
  });

  it("does not bring the inventory back under the pointer", () => {
    const { move, inventory, fire } = setupPanels();
    move(640, 40);
    fire("pointermove", 640, 40);
    move(640, 200);
    expect(inventory.classes.has("hud-bottom")).toBe(true);
    // Uncovering the player still wins.
    move(640, 680);
    expect(inventory.classes.has("hud-bottom")).toBe(false);
    move(640, 40);
    move(640, 200);
    fire("pointermove", 640, 400);
    move(640, 200);
    expect(inventory.classes.has("hud-bottom")).toBe(false);
  });

  it.each(["pointerout", "blur"])(
    "forgets the pointer on %s so panels can go home",
    (type) => {
      const { move, map, fire } = setupPanels();
      move(1200, 650);
      fire("pointermove", 1150, 600);
      move(700, 400);
      expect(map.style.top).not.toBe("");
      fire(type, 1150, 730);
      move(700, 400);
      expect(map.style.top).toBe("");
    },
  );

  it("ignores widgets hidden by CSS", () => {
    const { move, inventory } = setupPanels();
    inventory.visible = false;
    move(640, 40);
    expect(inventory.classes.has("hud-bottom")).toBe(false);
  });

  it("does not move lowered widgets just to measure them again", () => {
    const { move, inventory } = setupPanels();
    move(640, 40);
    move(640, 41);
    const remove = vi.spyOn(inventory.classList, "remove");
    move(640, 42);
    expect(remove).not.toHaveBeenCalled();
    VIEW.width = 1100;
    move(640, 42);
    expect(remove).toHaveBeenCalled();
    expect(inventory.classes.has("hud-bottom")).toBe(true);
  });
});

describe("choosePanelPlacement in a cramped window", () => {
  const area = { left: 0, top: 0, right: 400, bottom: 300 };
  const size = { width: 100, height: 100 };
  const anchors: PanelAnchor[] = [
    { side: "right", edge: "bottom" },
    { side: "right", edge: "top" },
    { side: "left", edge: "bottom" },
  ];
  const player = { left: 320, top: 220, right: 384, bottom: 284 };
  // Another element covers everything, so no anchor fits.
  const occupied = [area];

  it("avoids the pointer before it avoids overlap", () => {
    const place = (pointer: { x: number; y: number } | null): number =>
      choosePanelPlacement(size, 10, anchors, 0, {
        area,
        player,
        occupied,
        pointer,
      }).anchor;
    expect(place(null)).toBe(1);
    expect(place({ x: 350, y: 50 })).toBe(2);
  });

  it("uncovers the player before it avoids the pointer", () => {
    const placement = choosePanelPlacement(size, 10, anchors.slice(0, 2), 0, {
      area,
      player,
      occupied,
      pointer: { x: 350, y: 50 },
    });
    expect(placement.anchor).toBe(1);
  });
});
