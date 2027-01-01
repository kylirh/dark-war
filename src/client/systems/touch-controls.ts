/**
 * Plays the game by touch.
 *
 * Hold anywhere to walk toward the finger and lift to stop. Tap to walk
 * somewhere, talk, open, read or pick up. Touch an enemy to attack it, with a
 * second finger if the first is walking. Pinch to zoom. Everything else is a
 * few buttons that appear only when they can do something.
 *
 * This class owns gestures and buttons. What a touch means in the world is
 * answered by the host, so no game rule lives here.
 */
import { pinchStep } from "./touch-steering";

/** What a finger landed on, in the order the host checks for it. */
export type TouchTarget =
  /** Repeats while held: shooting an enemy, digging at a wall. */
  | {
      kind: "repeat";
      act: () => void;
      /** Whether to carry on once it is no longer under a resting finger. */
      persists?: () => boolean;
    }
  /** Acts on a tap. Holding walks instead. */
  | { kind: "tap"; act: () => void }
  /** Open ground. Walking starts at once; a quick tap calls `act`. */
  | { kind: "ground"; act: () => void };

export interface TouchButton {
  id: string;
  label: string;
  /** Big buttons sit under the thumb, small ones in a row beside them. */
  big?: boolean;
  icon?: HTMLCanvasElement | null;
  /** Calls `press` again and again while held. */
  repeat?: boolean;
  /** Shows the button as switched on. */
  on?: boolean;
  press?: () => void;
  /** The button is no longer held, for whatever reason. */
  release?: () => void;
  /** The finger lifted on the button. Never follows an interrupted touch. */
  tap?: () => void;
}

export interface TouchHost {
  /** Whether the world takes touches at all right now. */
  isActive(): boolean;
  targetAt(clientX: number, clientY: number): TouchTarget;
  /** Steer toward a screen point, every frame. Undefined means let go. */
  steer(point: { x: number; y: number } | undefined): void;
  zoom(step: -1 | 1): void;
  /** The buttons that make sense now. Same ids keep the same elements. */
  buttons(): readonly TouchButton[];
}

/** A finger that stays this long on something tappable starts walking. */
const HOLD_MS = 220;
const TAP_MS = 220;
const TAP_SLOP_PX = 14;
const REPEAT_MS = 250;

interface Finger {
  x: number;
  y: number;
  startX: number;
  startY: number;
  startedAt: number;
  target: TouchTarget;
  steering: boolean;
  nextRepeatAt: number;
}

interface ButtonView {
  root: HTMLButtonElement;
  label: HTMLSpanElement;
  icon: HTMLCanvasElement;
  spec: TouchButton;
  heldBy?: number;
  nextRepeatAt: number;
}

export class TouchControls {
  private readonly abort = new AbortController();
  private readonly root = document.createElement("div");
  private readonly small = document.createElement("div");
  private readonly large = document.createElement("div");
  private readonly fingers = new Map<number, Finger>();
  private readonly views = new Map<string, ButtonView>();
  private pinch?: { a: number; b: number; distance: number };
  private wasSteering = false;

  public constructor(
    canvas: HTMLCanvasElement,
    private readonly host: TouchHost,
  ) {
    this.root.className = "touch-controls";
    this.small.className = "touch-row";
    this.large.className = "touch-row touch-row-big";
    this.root.append(this.small, this.large);
    document.querySelector(".game-area")?.append(this.root);

    const { signal } = this.abort;
    canvas.addEventListener("pointerdown", this.onDown, { signal });
    window.addEventListener("pointermove", this.onMove, { signal });
    window.addEventListener("pointerup", this.onUp, { signal });
    window.addEventListener("pointercancel", this.onCancel, { signal });
    window.addEventListener("blur", this.releaseAll, { signal });
    // Otherwise the browser follows every touch with a pretend mouse click,
    // which the game would take for a shot.
    canvas.addEventListener("touchstart", (event) => event.preventDefault(), {
      signal,
      passive: false,
    });
  }

  public dispose(): void {
    this.releaseAll();
    this.abort.abort();
    this.root.remove();
  }

  /** Run held gestures and refresh the buttons. Call once per frame. */
  public update(now: number): void {
    const active = this.host.isActive();
    this.root.hidden = !active;
    if (!active) {
      this.releaseAll();
      return;
    }
    let steering: Finger | undefined;
    for (const finger of this.fingers.values()) {
      if (finger.target.kind === "repeat") {
        if (now >= finger.nextRepeatAt) {
          finger.nextRepeatAt = now + REPEAT_MS;
          this.repeat(finger);
        }
        continue;
      }
      if (now - finger.startedAt >= HOLD_MS || this.hasMoved(finger))
        finger.steering = true;
      if (finger.steering) steering ??= finger;
    }
    if (this.pinch) steering = undefined;
    if (steering || this.wasSteering) this.host.steer(steering);
    this.wasSteering = steering !== undefined;

    this.syncButtons(this.host.buttons());
    for (const view of this.views.values()) {
      if (view.heldBy === undefined || !view.spec.repeat) continue;
      if (now < view.nextRepeatAt) continue;
      view.nextRepeatAt = now + REPEAT_MS;
      view.spec.press?.();
    }
  }

  /**
   * Act on what is under the finger now, or carry on with a target that moved
   * away by itself. An attack that loses its target pauses; it never turns into
   * walking.
   */
  private repeat(finger: Finger): void {
    const next = this.host.targetAt(finger.x, finger.y);
    if (next.kind === "repeat") finger.target = next;
    else if (
      finger.target.kind !== "repeat" ||
      this.hasMoved(finger) ||
      !finger.target.persists?.()
    )
      return;
    finger.target.act();
  }

  private hasMoved(finger: Finger): boolean {
    return (
      Math.hypot(finger.x - finger.startX, finger.y - finger.startY) >
      TAP_SLOP_PX
    );
  }

  private readonly onDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" || !this.host.isActive()) return;
    event.preventDefault();
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    const now = performance.now();
    const { clientX: x, clientY: y } = event;
    const target = this.host.targetAt(x, y);
    const finger: Finger = {
      x,
      y,
      startX: x,
      startY: y,
      startedAt: now,
      target,
      steering: target.kind === "ground",
      nextRepeatAt: now + REPEAT_MS,
    };
    const other = [...this.fingers].find(([, f]) => f.target.kind !== "repeat");
    this.fingers.set(event.pointerId, finger);
    if (target.kind === "repeat") target.act();
    else if (other && !this.pinch)
      this.pinch = {
        a: other[0],
        b: event.pointerId,
        distance: Math.hypot(other[1].x - x, other[1].y - y),
      };
  };

  private readonly onMove = (event: PointerEvent): void => {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    finger.x = event.clientX;
    finger.y = event.clientY;
    const { pinch } = this;
    if (!pinch) return;
    const a = this.fingers.get(pinch.a);
    const b = this.fingers.get(pinch.b);
    if (!a || !b) return;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    const step = pinchStep(pinch.distance, distance);
    if (step === 0) return;
    pinch.distance = distance;
    this.host.zoom(step);
  };

  private readonly onUp = (event: PointerEvent): void => {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) {
      const view = [...this.views.values()].find(
        (candidate) => candidate.heldBy === event.pointerId,
      );
      this.releaseButton(event.pointerId);
      const lifted = document.elementFromPoint(event.clientX, event.clientY);
      if (view?.root.contains(lifted) && this.host.isActive())
        view.spec.tap?.();
      return;
    }
    const pinching = this.pinch !== undefined;
    this.drop(event.pointerId);
    if (pinching || finger.target.kind === "repeat") return;
    if (
      performance.now() - finger.startedAt > TAP_MS ||
      this.hasMoved(finger) ||
      !this.host.isActive()
    )
      return;
    // Stop first: lifting must not cancel the walk that the tap starts.
    this.stopSteering();
    finger.target.act();
  };

  private readonly onCancel = (event: PointerEvent): void => {
    this.drop(event.pointerId);
    this.releaseButton(event.pointerId);
  };

  private drop(pointerId: number): void {
    const finger = this.fingers.get(pointerId);
    if (!finger) return;
    this.fingers.delete(pointerId);
    if (this.pinch?.a !== pointerId && this.pinch?.b !== pointerId) return;
    // The finger left over from a pinch must not set off walking.
    this.pinch = undefined;
    this.fingers.clear();
  }

  private stopSteering(): void {
    if (!this.wasSteering) return;
    this.wasSteering = false;
    this.host.steer(undefined);
  }

  private readonly releaseAll = (): void => {
    for (const id of [...this.fingers.keys()]) this.drop(id);
    for (const view of this.views.values())
      if (view.heldBy !== undefined) this.releaseButton(view.heldBy);
    this.stopSteering();
  };

  private releaseButton(pointerId: number): void {
    for (const view of this.views.values()) {
      if (view.heldBy !== pointerId) continue;
      view.heldBy = undefined;
      view.root.classList.remove("held");
      view.spec.release?.();
    }
  }

  private syncButtons(specs: readonly TouchButton[]): void {
    const ids = new Set(specs.map((spec) => spec.id));
    for (const [id, view] of this.views) {
      if (ids.has(id)) continue;
      if (view.heldBy !== undefined) this.releaseButton(view.heldBy);
      view.root.remove();
      this.views.delete(id);
    }
    specs.forEach((spec) => {
      const view = this.views.get(spec.id) ?? this.createButton(spec);
      view.spec = spec;
      if (view.label.textContent !== spec.label)
        view.label.textContent = spec.label;
      view.root.classList.toggle("on", spec.on === true);
      const { icon } = view;
      icon.hidden = !spec.icon;
      if (spec.icon) {
        // The source canvas is redrawn only when the item changes, but copying
        // one small canvas is cheaper than finding out whether it did.
        if (icon.width !== spec.icon.width) icon.width = spec.icon.width;
        if (icon.height !== spec.icon.height) icon.height = spec.icon.height;
        const context = icon.getContext("2d");
        context?.clearRect(0, 0, icon.width, icon.height);
        context?.drawImage(spec.icon, 0, 0);
      }
    });
  }

  private createButton(spec: TouchButton): ButtonView {
    const root = document.createElement("button");
    root.type = "button";
    root.className = "touch-button";
    root.dataset.action = spec.id;
    const icon = document.createElement("canvas");
    const label = document.createElement("span");
    root.append(icon, label);
    const view: ButtonView = { root, label, icon, spec, nextRepeatAt: 0 };
    this.views.set(spec.id, view);
    // No pretend mouse click afterwards: it would land on whatever the button
    // has just opened.
    root.addEventListener("touchstart", (event) => event.preventDefault(), {
      passive: false,
    });
    root.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      if (view.heldBy !== undefined) return;
      view.heldBy = event.pointerId;
      view.nextRepeatAt = performance.now() + REPEAT_MS;
      root.classList.add("held");
      view.spec.press?.();
    });
    // A keyboard or a screen reader clicks without a pointer.
    root.addEventListener("click", (event) => {
      if (event.detail !== 0) return;
      view.spec.press?.();
      view.spec.release?.();
      view.spec.tap?.();
    });
    (spec.big ? this.large : this.small).append(root);
    return view;
  }
}
