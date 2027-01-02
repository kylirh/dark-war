/**
 * Pointer-transparent drawn targeting reticle and CSS cursor fallback.
 *
 * Owns the single cursor/reticle presentation over `#game`. When mounted in a
 * DOM container, renders a crisp pixel-art SVG reticle plus non-color status
 * symbol and short label while hiding the native OS pointer via CSS. When
 * overlay rendering is unavailable (or CSS fallback is forced), writes the
 * semantic CSS fallback cursor directly onto the canvas.
 */

import {
  TargetPreview,
  TargetReticleShape,
  TargetStatus,
} from "./target-preview";

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ReticleViewportRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface ReticlePlacement {
  readonly x: number;
  readonly y: number;
  readonly flipLeft: boolean;
  readonly flipUp: boolean;
}

export interface TargetReticleOptions {
  /** Host container for the overlay (defaults to canvas.parentElement). */
  readonly container?: HTMLElement | null;
  /** Skip the drawn DOM overlay and drive the canvas CSS cursor directly. */
  readonly forceCssFallback?: boolean;
}

const FLIP_RIGHT_MARGIN_PX = 148;
const FLIP_BOTTOM_MARGIN_PX = 44;

const SHAPE_SVG: Readonly<Record<TargetReticleShape, string>> = {
  bullseye:
    '<rect x="7" y="1" width="2" height="3" />' +
    '<rect x="7" y="12" width="2" height="3" />' +
    '<rect x="1" y="7" width="3" height="2" />' +
    '<rect x="12" y="7" width="3" height="2" />' +
    '<rect x="5" y="3" width="6" height="1" />' +
    '<rect x="5" y="12" width="6" height="1" />' +
    '<rect x="3" y="5" width="1" height="6" />' +
    '<rect x="12" y="5" width="1" height="6" />' +
    '<rect x="4" y="4" width="1" height="1" />' +
    '<rect x="11" y="4" width="1" height="1" />' +
    '<rect x="4" y="11" width="1" height="1" />' +
    '<rect x="11" y="11" width="1" height="1" />' +
    '<rect x="7" y="7" width="2" height="2" class="target-reticle-core" />',
  move:
    '<rect x="7" y="3" width="2" height="2" />' +
    '<rect x="5" y="5" width="2" height="2" />' +
    '<rect x="9" y="5" width="2" height="2" />' +
    '<rect x="3" y="7" width="2" height="2" />' +
    '<rect x="11" y="7" width="2" height="2" />' +
    '<rect x="5" y="9" width="2" height="2" />' +
    '<rect x="9" y="9" width="2" height="2" />' +
    '<rect x="7" y="11" width="2" height="2" />' +
    '<rect x="7" y="7" width="2" height="2" class="target-reticle-core" />',
  interact:
    '<rect x="2" y="2" width="4" height="2" />' +
    '<rect x="2" y="2" width="2" height="4" />' +
    '<rect x="10" y="2" width="4" height="2" />' +
    '<rect x="12" y="2" width="2" height="4" />' +
    '<rect x="2" y="12" width="4" height="2" />' +
    '<rect x="2" y="10" width="2" height="4" />' +
    '<rect x="10" y="12" width="4" height="2" />' +
    '<rect x="12" y="10" width="2" height="4" />' +
    '<rect x="7" y="7" width="2" height="2" class="target-reticle-core" />',
  pickaxe:
    '<rect x="3" y="2" width="8" height="2" />' +
    '<rect x="2" y="4" width="3" height="2" />' +
    '<rect x="10" y="4" width="3" height="2" />' +
    '<rect x="7" y="4" width="2" height="10" />' +
    '<rect x="6" y="7" width="4" height="2" class="target-reticle-core" />',
  water:
    '<rect x="7" y="2" width="2" height="2" />' +
    '<rect x="6" y="4" width="4" height="2" />' +
    '<rect x="5" y="6" width="6" height="3" />' +
    '<rect x="4" y="9" width="8" height="3" />' +
    '<rect x="5" y="12" width="6" height="2" />' +
    '<rect x="6" y="8" width="2" height="2" class="target-reticle-core" />',
  mine:
    '<rect x="1" y="1" width="4" height="2" />' +
    '<rect x="1" y="1" width="2" height="4" />' +
    '<rect x="11" y="1" width="4" height="2" />' +
    '<rect x="13" y="1" width="2" height="4" />' +
    '<rect x="1" y="13" width="4" height="2" />' +
    '<rect x="1" y="11" width="2" height="4" />' +
    '<rect x="11" y="13" width="4" height="2" />' +
    '<rect x="13" y="11" width="2" height="4" />' +
    '<rect x="7" y="5" width="2" height="6" class="target-reticle-core" />' +
    '<rect x="5" y="7" width="6" height="2" class="target-reticle-core" />',
  build:
    '<rect x="2" y="2" width="12" height="2" />' +
    '<rect x="2" y="12" width="12" height="2" />' +
    '<rect x="2" y="2" width="2" height="12" />' +
    '<rect x="12" y="2" width="2" height="12" />' +
    '<rect x="6" y="6" width="4" height="4" class="target-reticle-core" />',
  dismantle:
    '<rect x="2" y="2" width="4" height="2" />' +
    '<rect x="2" y="2" width="2" height="4" />' +
    '<rect x="10" y="2" width="4" height="2" />' +
    '<rect x="12" y="2" width="2" height="4" />' +
    '<rect x="2" y="12" width="4" height="2" />' +
    '<rect x="2" y="10" width="2" height="4" />' +
    '<rect x="10" y="12" width="4" height="2" />' +
    '<rect x="12" y="10" width="2" height="4" />' +
    '<rect x="5" y="7" width="6" height="2" class="target-reticle-core" />',
};

const STATUS_OVERLAY_SVG: Readonly<Record<TargetStatus, string>> = {
  valid: "",
  blocked:
    '<rect x="3" y="11" width="2" height="2" class="target-reticle-mark" />' +
    '<rect x="5" y="9" width="2" height="2" class="target-reticle-mark" />' +
    '<rect x="7" y="7" width="2" height="2" class="target-reticle-mark" />' +
    '<rect x="9" y="5" width="2" height="2" class="target-reticle-mark" />' +
    '<rect x="11" y="3" width="2" height="2" class="target-reticle-mark" />',
  empty:
    '<rect x="6" y="6" width="4" height="4" class="target-reticle-void" />',
  "out-of-range":
    '<rect x="11" y="1" width="4" height="1" class="target-reticle-mark" />' +
    '<rect x="14" y="1" width="1" height="4" class="target-reticle-mark" />' +
    '<rect x="12" y="3" width="1" height="1" class="target-reticle-mark" />',
};

/** Compute viewport-local reticle coordinates and badge flip direction. */
export function positionReticleInViewport(
  point: ScreenPoint,
  viewport: ReticleViewportRect,
): ReticlePlacement {
  const x = Math.max(0, Math.min(viewport.width, point.x - viewport.left));
  const y = Math.max(0, Math.min(viewport.height, point.y - viewport.top));
  return {
    x: Math.round(x),
    y: Math.round(y),
    flipLeft: x > viewport.width - FLIP_RIGHT_MARGIN_PX,
    flipUp: y > viewport.height - FLIP_BOTTOM_MARGIN_PX,
  };
}

/** Build the crisp 16×16 SVG markup for a reticle shape and status. */
export function reticleSvgMarkup(
  shape: TargetReticleShape,
  status: TargetStatus,
): string {
  return (
    '<svg class="target-reticle-svg" viewBox="0 0 16 16" ' +
    'shape-rendering="crispEdges" aria-hidden="true">' +
    SHAPE_SVG[shape] +
    STATUS_OVERLAY_SVG[status] +
    "</svg>"
  );
}

/** Drawn targeting reticle overlay with automatic CSS cursor fallback. */
export class TargetReticle {
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement | null;
  private readonly root: HTMLElement | null;
  private readonly glyphEl: HTMLElement | null;
  private readonly symbolEl: HTMLElement | null;
  private readonly labelEl: HTMLElement | null;
  private readonly useDrawnReticle: boolean;
  private lastSignature = "";
  private lastCursor = "";
  private disposed = false;

  public constructor(
    canvas: HTMLCanvasElement,
    options: TargetReticleOptions = {},
  ) {
    this.canvas = canvas;
    const fallbackHost = canvas.parentElement ?? null;
    const host =
      options.container !== undefined ? options.container : fallbackHost;
    this.container = host;

    const canMount =
      !options.forceCssFallback &&
      host !== null &&
      typeof document !== "undefined" &&
      typeof document.createElement === "function";

    this.useDrawnReticle = canMount;

    if (canMount && host) {
      const root = document.createElement("div");
      root.className = "target-reticle";
      root.hidden = true;
      root.style.pointerEvents = "none";
      root.setAttribute("aria-hidden", "true");

      const glyph = document.createElement("span");
      glyph.className = "target-reticle-glyph";
      glyph.style.pointerEvents = "none";

      const badge = document.createElement("span");
      badge.className = "target-reticle-badge";
      badge.style.pointerEvents = "none";

      const symbol = document.createElement("span");
      symbol.className = "target-reticle-symbol";
      symbol.style.pointerEvents = "none";

      const label = document.createElement("span");
      label.className = "target-reticle-label";
      label.style.pointerEvents = "none";

      badge.appendChild(symbol);
      badge.appendChild(label);
      root.appendChild(glyph);
      root.appendChild(badge);
      host.appendChild(root);

      this.root = root;
      this.glyphEl = glyph;
      this.symbolEl = symbol;
      this.labelEl = label;
    } else {
      this.root = null;
      this.glyphEl = null;
      this.symbolEl = null;
      this.labelEl = null;
    }
  }

  /** Whether the drawn DOM reticle is active (false means CSS fallback mode). */
  public get isDrawnOverlayEnabled(): boolean {
    return this.useDrawnReticle && this.root !== null && !this.disposed;
  }

  /** Apply one targeting preview decision, or clear when null/inactive. */
  public update(
    preview: TargetPreview | null,
    screenPoint: ScreenPoint | null,
  ): void {
    if (this.disposed) return;
    if (!preview || !screenPoint) {
      this.clear();
      return;
    }

    if (this.lastCursor !== preview.cssCursor) {
      this.canvas.style.setProperty("--target-cursor", preview.cssCursor);
      this.lastCursor = preview.cssCursor;
    }
    this.canvas.classList.add("target-cursor-managed");

    if (!this.useDrawnReticle || !this.root) {
      this.canvas.classList.remove("target-reticle-active");
      if (this.canvas.style.cursor !== preview.cssCursor) {
        this.canvas.style.cursor = preview.cssCursor;
      }
      this.lastSignature = preview.signature;
      return;
    }

    this.canvas.classList.add("target-reticle-active");
    if (this.canvas.style.cursor !== "") {
      this.canvas.style.cursor = "";
    }

    const hostRect = this.container?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    };
    const placement = positionReticleInViewport(screenPoint, {
      left: hostRect.left,
      top: hostRect.top,
      width: hostRect.width,
      height: hostRect.height,
    });

    const { x, y, flipLeft, flipUp } = placement;
    this.root.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    this.root.classList.toggle("flip-left", flipLeft);
    this.root.classList.toggle("flip-up", flipUp);

    if (this.root.hidden || preview.signature !== this.lastSignature) {
      this.lastSignature = preview.signature;
      this.root.hidden = false;
      this.root.dataset.intent = preview.intent;
      this.root.dataset.shape = preview.shape;
      this.root.dataset.status = preview.status;
      if (this.glyphEl) {
        this.glyphEl.innerHTML = reticleSvgMarkup(
          preview.shape,
          preview.status,
        );
      }
      if (this.symbolEl) this.symbolEl.textContent = preview.statusSymbol;
      if (this.labelEl) this.labelEl.textContent = preview.label;
    }
  }

  /** Hide the reticle, wipe stale hint text, and restore default canvas cursor. */
  public clear(): void {
    this.lastSignature = "";
    this.lastCursor = "";
    this.canvas.classList.remove(
      "target-reticle-active",
      "target-cursor-managed",
    );
    this.canvas.style.removeProperty("--target-cursor");
    if (this.canvas.style.cursor !== "") {
      this.canvas.style.cursor = "";
    }

    if (this.root) {
      this.root.hidden = true;
      delete this.root.dataset.intent;
      delete this.root.dataset.shape;
      delete this.root.dataset.status;
      this.root.classList.remove("flip-left", "flip-up");
    }
    if (this.glyphEl) this.glyphEl.innerHTML = "";
    if (this.symbolEl) this.symbolEl.textContent = "";
    if (this.labelEl) this.labelEl.textContent = "";
  }

  /** Remove DOM nodes and restore the canvas cursor. */
  public dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    this.root?.remove();
  }
}
