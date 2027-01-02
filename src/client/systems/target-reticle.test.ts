/**
 * Unit tests for the pointer-transparent drawn targeting reticle and CSS
 * cursor fallback controller.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TARGET_STATUS_SYMBOLS,
  TargetPreview,
  TargetReticleShape,
  TargetStatus,
} from "./target-preview";
import {
  positionReticleInViewport,
  reticleSvgMarkup,
  TargetReticle,
} from "./target-reticle";

class FakeClassList {
  private readonly classes = new Set<string>();

  public add(...names: string[]): void {
    for (const name of names) this.classes.add(name);
  }

  public remove(...names: string[]): void {
    for (const name of names) this.classes.delete(name);
  }

  public toggle(name: string, force?: boolean): boolean {
    const next = force ?? !this.classes.has(name);
    if (next) this.classes.add(name);
    else this.classes.delete(name);
    return next;
  }

  public contains(name: string): boolean {
    return this.classes.has(name);
  }
}

class FakeStyle {
  public pointerEvents = "";
  public transform = "";
  public cursor = "";
  public readonly props = new Map<string, string>();

  public setProperty(name: string, value: string): void {
    this.props.set(name, value);
  }

  public removeProperty(name: string): void {
    this.props.delete(name);
  }
}

class FakeElement {
  public className = "";
  public hidden = false;
  public innerHTML = "";
  public textContent = "";
  public readonly dataset: Record<string, string | undefined> = {};
  public readonly attributes = new Map<string, string>();
  public readonly children: FakeElement[] = [];
  public readonly classList = new FakeClassList();
  public readonly style = new FakeStyle();
  public parentElement: FakeElement | null = null;
  public rect = { left: 10, top: 20, width: 640, height: 480 };
  public readonly remove = vi.fn(() => {
    if (!this.parentElement) return;
    const index = this.parentElement.children.indexOf(this);
    if (index >= 0) this.parentElement.children.splice(index, 1);
    this.parentElement = null;
  });

  public appendChild(child: FakeElement): FakeElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  public getBoundingClientRect(): {
    left: number;
    top: number;
    width: number;
    height: number;
  } {
    return this.rect;
  }
}

function makePreview(overrides: Partial<TargetPreview> = {}): TargetPreview {
  const status: TargetStatus = overrides.status ?? "valid";
  const intent = overrides.intent ?? "pistol";
  const shape = overrides.shape ?? "bullseye";
  const label = overrides.label ?? "Fire";
  const cssCursor = overrides.cssCursor ?? "crosshair";
  const action = overrides.action ?? "fire";
  return {
    intent,
    shape,
    status,
    statusSymbol: TARGET_STATUS_SYMBOLS[status],
    label,
    cssCursor,
    tile: overrides.tile ?? { x: 4, y: 5 },
    world: overrides.world ?? { x: 144, y: 176 },
    action,
    signature: `${intent}|${shape}|${status}|${label}|${cssCursor}|${action}`,
  };
}

describe("reticle geometry and SVG markup", () => {
  it("clamps coordinates and flips near viewport edges", () => {
    const viewport = { left: 10, top: 20, width: 640, height: 480 };
    expect(positionReticleInViewport({ x: 110, y: 120 }, viewport)).toEqual({
      x: 100,
      y: 100,
      flipLeft: false,
      flipUp: false,
    });
    expect(positionReticleInViewport({ x: 640, y: 495 }, viewport)).toEqual({
      x: 630,
      y: 475,
      flipLeft: true,
      flipUp: true,
    });
    expect(positionReticleInViewport({ x: -50, y: 900 }, viewport)).toEqual({
      x: 0,
      y: 480,
      flipLeft: false,
      flipUp: true,
    });
  });

  it("produces distinct SVG markup across shapes and status overlays", () => {
    const shapes: TargetReticleShape[] = [
      "bullseye",
      "move",
      "interact",
      "pickaxe",
      "water",
      "mine",
      "build",
      "dismantle",
    ];
    const shapeSvgs = shapes.map((shape) => reticleSvgMarkup(shape, "valid"));
    expect(new Set(shapeSvgs).size).toBe(shapes.length);

    const statuses: TargetStatus[] = [
      "valid",
      "blocked",
      "empty",
      "out-of-range",
    ];
    const statusSvgs = statuses.map((status) =>
      reticleSvgMarkup("bullseye", status),
    );
    expect(new Set(statusSvgs).size).toBe(statuses.length);
  });
});

describe("TargetReticle", () => {
  let viewport: FakeElement;
  let canvas: FakeElement;

  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: () => new FakeElement(),
    });
    viewport = new FakeElement();
    canvas = new FakeElement();
    viewport.appendChild(canvas);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders a pointer-transparent reticle and clears hints", () => {
    const reticle = new TargetReticle(canvas as unknown as HTMLCanvasElement);
    expect(reticle.isDrawnOverlayEnabled).toBe(true);
    expect(viewport.children).toHaveLength(2);

    const root = viewport.children[1];
    const glyph = root.children[0];
    const badge = root.children[1];
    const symbol = badge.children[0];
    const label = badge.children[1];

    expect(root.hidden).toBe(true);
    expect(root.style.pointerEvents).toBe("none");
    expect(root.attributes.get("aria-hidden")).toBe("true");

    const pistol = makePreview();
    reticle.update(pistol, { x: 210, y: 180 });
    expect(root.hidden).toBe(false);
    expect(root.dataset.intent).toBe("pistol");
    expect(root.dataset.status).toBe("valid");
    expect(root.dataset.shape).toBe("bullseye");
    expect(root.style.transform).toBe("translate3d(200px, 160px, 0)");
    expect(symbol.textContent).toBe(TARGET_STATUS_SYMBOLS.valid);
    expect(label.textContent).toBe("Fire");
    expect(glyph.innerHTML).toContain("target-reticle-svg");
    expect(canvas.classList.contains("target-reticle-active")).toBe(true);
    expect(canvas.classList.contains("target-cursor-managed")).toBe(true);
    expect(canvas.style.props.get("--target-cursor")).toBe("crosshair");
    expect(canvas.style.cursor).toBe("");

    // Rapid switch replaces previous hint completely.
    const emptyWater = makePreview({
      intent: "watering",
      shape: "water",
      status: "empty",
      label: "Can empty",
      cssCursor: "no-drop",
      action: "empty-can",
    });
    reticle.update(emptyWater, { x: 640, y: 495 });
    expect(root.dataset.intent).toBe("watering");
    expect(root.dataset.status).toBe("empty");
    expect(symbol.textContent).toBe(TARGET_STATUS_SYMBOLS.empty);
    expect(label.textContent).toBe("Can empty");
    expect(root.classList.contains("flip-left")).toBe(true);
    expect(root.classList.contains("flip-up")).toBe(true);
    expect(canvas.style.props.get("--target-cursor")).toBe("no-drop");

    // Clearing hides and wipes stale text, SVG, attributes, and cursor classes.
    reticle.clear();
    expect(root.hidden).toBe(true);
    expect(symbol.textContent).toBe("");
    expect(label.textContent).toBe("");
    expect(glyph.innerHTML).toBe("");
    expect(root.dataset.intent).toBeUndefined();
    expect(canvas.classList.contains("target-reticle-active")).toBe(false);
    expect(canvas.classList.contains("target-cursor-managed")).toBe(false);
    expect(canvas.style.props.has("--target-cursor")).toBe(false);

    // Dispose removes the overlay and ignores subsequent updates.
    reticle.dispose();
    expect(root.remove).toHaveBeenCalledTimes(1);
    expect(reticle.isDrawnOverlayEnabled).toBe(false);
    reticle.update(pistol, { x: 200, y: 200 });
    expect(canvas.classList.contains("target-reticle-active")).toBe(false);
  });

  it("drives canvas CSS cursor directly in CSS fallback mode", () => {
    const reticle = new TargetReticle(canvas as unknown as HTMLCanvasElement, {
      forceCssFallback: true,
    });
    expect(reticle.isDrawnOverlayEnabled).toBe(false);
    expect(viewport.children).toHaveLength(1);

    reticle.update(
      makePreview({
        intent: "watering",
        shape: "water",
        status: "valid",
        label: "Refill",
        cssCursor: "copy",
        action: "refill",
      }),
      { x: 100, y: 100 },
    );
    expect(canvas.style.cursor).toBe("copy");
    expect(canvas.classList.contains("target-cursor-managed")).toBe(true);
    expect(canvas.classList.contains("target-reticle-active")).toBe(false);

    reticle.update(null, null);
    expect(canvas.style.cursor).toBe("");
    expect(canvas.classList.contains("target-cursor-managed")).toBe(false);

    reticle.dispose();
  });
});
