/**
 * In-game first-play guided tour for offline ground play.
 *
 * Presents one compact numbered control tip at a time from
 * {@link buildFirstPlayHints}, persists dismissal/completion locally with
 * guarded storage access, exposes a discreet replay trigger after dismissal,
 * and avoids per-frame DOM churn, global hotkeys, and focus theft.
 */

import {
  buildFirstPlayHints,
  type FirstPlayHint,
  type FirstPlayHintBindings,
} from "./first-play-hints";

export const FIRST_PLAY_TOUR_STORAGE_KEY = "darkwar-first-play-tour";

export interface FirstPlayTourStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type FirstPlayTourStatus = "active" | "dismissed";
export type FirstPlayTourMode = "hidden" | "active" | "dismissed";

export interface FirstPlayTourOptions {
  readonly keyBindings: FirstPlayHintBindings;
  readonly container?: HTMLElement | null;
  readonly storage?: FirstPlayTourStorage | null;
  readonly storageKey?: string;
}

export interface FirstPlayTourSyncState {
  readonly visible: boolean;
  readonly keyBindings: FirstPlayHintBindings;
}

export interface FirstPlayTourSnapshot {
  readonly mode: FirstPlayTourMode;
  readonly status: FirstPlayTourStatus;
  readonly suppressed: boolean;
  readonly stepIndex: number;
  readonly stepCount: number;
  readonly currentHint: FirstPlayHint;
}

function resolveDefaultStorage(): FirstPlayTourStorage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Read whether the first-play tour was previously dismissed or completed.
 * Any storage or JSON failure safely falls back to showing the tour.
 */
export function readFirstPlayTourDismissed(
  storage: FirstPlayTourStorage | null = resolveDefaultStorage(),
  storageKey: string = FIRST_PLAY_TOUR_STORAGE_KEY,
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {
      dismissed?: unknown;
      completed?: unknown;
    } | null;
    if (!parsed || typeof parsed !== "object") return false;
    return parsed.dismissed === true || parsed.completed === true;
  } catch {
    return false;
  }
}

/**
 * Persist tour dismissal or completion locally without affecting saves or
 * user preferences. Returns false when storage is unavailable or throws.
 */
export function writeFirstPlayTourDismissed(
  storage: FirstPlayTourStorage | null = resolveDefaultStorage(),
  storageKey: string = FIRST_PLAY_TOUR_STORAGE_KEY,
  completed: boolean = false,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(
      storageKey,
      JSON.stringify({ version: 1, dismissed: true, completed }),
    );
    return true;
  } catch {
    return false;
  }
}

function bindingsSignature(keyBindings: FirstPlayHintBindings): string {
  return [
    keyBindings.moveUp,
    keyBindings.moveLeft,
    keyBindings.moveDown,
    keyBindings.moveRight,
    keyBindings.pickup,
    keyBindings.interact,
    keyBindings.inventory,
    keyBindings.reload,
    keyBindings.rest,
    keyBindings.gameMenu,
  ].join("|");
}

function isButtonActivationKey(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return (
    event.key === "Enter" ||
    event.key === " " ||
    event.key === "Spacebar" ||
    event.code === "Enter" ||
    event.code === "NumpadEnter" ||
    event.code === "Space"
  );
}

/**
 * Non-modal floating HUD widget guiding new solo players through all eight
 * ground controls, with Back, Next, Finish, Dismiss, and explicit Replay.
 */
export class FirstPlayTour {
  private readonly storage: FirstPlayTourStorage | null;
  private readonly storageKey: string;
  private readonly root: HTMLElement | null;
  private readonly card: HTMLElement | null;
  private readonly stepEl: HTMLElement | null;
  private readonly textEl: HTMLElement | null;
  private readonly backButton: HTMLButtonElement | null;
  private readonly primaryButton: HTMLButtonElement | null;
  private readonly dismissButton: HTMLButtonElement | null;
  private readonly replayButton: HTMLButtonElement | null;
  private readonly interceptedKeys = new Set<string>();

  private hints: FirstPlayHint[];
  private bindingsSig: string;
  private status: FirstPlayTourStatus;
  private suppressed = true;
  private stepIndex = 0;
  private disposed = false;

  private renderedMode: FirstPlayTourMode | null = null;
  private renderedStepIndex = -1;
  private renderedBindingsSig = "";
  private renderedHintId = "";
  private renderedStepLabel = "";
  private renderedHintText = "";
  private renderedBackDisabled: boolean | null = null;
  private renderedPrimaryLabel = "";
  private renderedPrimaryAction = "";

  public constructor(options: FirstPlayTourOptions) {
    const { storage } = options;
    this.storage = storage === undefined ? resolveDefaultStorage() : storage;
    this.storageKey = options.storageKey ?? FIRST_PLAY_TOUR_STORAGE_KEY;
    this.hints = buildFirstPlayHints(options.keyBindings);
    this.bindingsSig = bindingsSignature(options.keyBindings);
    this.status = readFirstPlayTourDismissed(this.storage, this.storageKey)
      ? "dismissed"
      : "active";

    const host = this.resolveHost(options.container);
    if (
      !host ||
      typeof document === "undefined" ||
      typeof document.createElement !== "function"
    ) {
      this.root = null;
      this.card = null;
      this.stepEl = null;
      this.textEl = null;
      this.backButton = null;
      this.primaryButton = null;
      this.dismissButton = null;
      this.replayButton = null;
      return;
    }

    const root = document.createElement("section");
    root.id = "first-play-tour";
    root.className = "first-play-tour";
    root.setAttribute("aria-label", "Controls tour");
    root.hidden = true;

    const card = document.createElement("div");
    card.className = "first-play-tour-card";
    card.dataset.tourCard = "";
    card.hidden = true;

    const header = document.createElement("div");
    header.className = "first-play-tour-header";

    const title = document.createElement("span");
    title.className = "first-play-tour-title";
    title.textContent = "Controls tour";

    const stepEl = document.createElement("span");
    stepEl.className = "first-play-tour-step";
    stepEl.dataset.tourStep = "";

    header.appendChild(title);
    header.appendChild(stepEl);

    const textEl = document.createElement("p");
    textEl.className = "first-play-tour-text";
    textEl.dataset.tourText = "";
    textEl.setAttribute("aria-live", "polite");
    textEl.setAttribute("aria-atomic", "true");

    const actions = document.createElement("div");
    actions.className = "first-play-tour-actions";

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "first-play-tour-button";
    backButton.dataset.tourAction = "back";
    backButton.textContent = "Back";

    const primaryButton = document.createElement("button");
    primaryButton.type = "button";
    primaryButton.className =
      "first-play-tour-button first-play-tour-button-primary";
    primaryButton.dataset.tourAction = "next";
    primaryButton.textContent = "Next";

    const dismissButton = document.createElement("button");
    dismissButton.type = "button";
    dismissButton.className =
      "first-play-tour-button first-play-tour-button-dismiss";
    dismissButton.dataset.tourAction = "dismiss";
    dismissButton.textContent = "Dismiss";

    actions.appendChild(backButton);
    actions.appendChild(primaryButton);
    actions.appendChild(dismissButton);

    card.appendChild(header);
    card.appendChild(textEl);
    card.appendChild(actions);

    const replayButton = document.createElement("button");
    replayButton.type = "button";
    replayButton.className = "first-play-tour-replay";
    replayButton.dataset.tourAction = "replay";
    replayButton.setAttribute("aria-label", "Replay controls tour");
    replayButton.title = "Replay controls tour";
    replayButton.textContent = "Controls tour";
    replayButton.hidden = true;

    root.appendChild(card);
    root.appendChild(replayButton);

    root.addEventListener("click", this.onClick);
    root.addEventListener("mousedown", this.onMouseDown);
    root.addEventListener("pointerdown", this.onPointerDown);
    root.addEventListener("touchstart", this.onTouchStart, { passive: true });
    root.addEventListener("contextmenu", this.onContextMenu);
    root.addEventListener("wheel", this.onWheel, { passive: true });
    root.addEventListener("keydown", this.onKeyDown);
    root.addEventListener("keyup", this.onKeyUp);
    root.addEventListener("focusout", this.onFocusOut);

    host.appendChild(root);

    this.root = root;
    this.card = card;
    this.stepEl = stepEl;
    this.textEl = textEl;
    this.backButton = backButton;
    this.primaryButton = primaryButton;
    this.dismissButton = dismissButton;
    this.replayButton = replayButton;
  }

  /**
   * Synchronize visibility and current keybindings from the active game loop.
   * Performs no DOM mutations when neither visibility, step, nor bindings
   * changed.
   */
  public sync(state: FirstPlayTourSyncState): void {
    if (this.disposed) return;
    const nextBindingsSig = bindingsSignature(state.keyBindings);
    if (nextBindingsSig !== this.bindingsSig) {
      this.bindingsSig = nextBindingsSig;
      this.hints = buildFirstPlayHints(state.keyBindings);
      if (this.stepIndex >= this.hints.length) {
        this.stepIndex = Math.max(0, this.hints.length - 1);
      }
    }
    this.suppressed = !state.visible;
    this.renderDom();
  }

  /** Step backward by one prompt, clamped at the first control hint. */
  public back(): boolean {
    if (this.disposed || this.status !== "active" || this.stepIndex <= 0) {
      return false;
    }
    this.stepIndex -= 1;
    this.renderDom();
    return true;
  }

  /** Step forward by one prompt, clamped at the final control hint. */
  public next(): boolean {
    if (this.disposed || this.status !== "active" || this.isLastStep()) {
      return false;
    }
    this.stepIndex += 1;
    this.renderDom();
    return true;
  }

  /** Complete the tour, persist dismissal locally, and reveal Replay. */
  public finish(): void {
    if (this.disposed) return;
    this.status = "dismissed";
    writeFirstPlayTourDismissed(this.storage, this.storageKey, true);
    this.renderDom();
  }

  /** Dismiss the tour from any step, persist locally, and reveal Replay. */
  public dismiss(): void {
    if (this.disposed) return;
    this.status = "dismissed";
    writeFirstPlayTourDismissed(this.storage, this.storageKey, false);
    this.renderDom();
  }

  /** Explicitly restart the guided tour from step 1 of 8. */
  public replay(): void {
    if (this.disposed) return;
    this.status = "active";
    this.stepIndex = 0;
    this.renderDom();
  }

  /** Read-only snapshot of current tour presentation and step state. */
  public getSnapshot(): FirstPlayTourSnapshot {
    return {
      mode: this.currentMode(),
      status: this.status,
      suppressed: this.suppressed,
      stepIndex: this.stepIndex,
      stepCount: this.hints.length,
      currentHint: this.hints[this.stepIndex],
    };
  }

  /** Remove all tour DOM elements and listeners. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.interceptedKeys.clear();
    if (this.root) {
      this.root.removeEventListener("click", this.onClick);
      this.root.removeEventListener("mousedown", this.onMouseDown);
      this.root.removeEventListener("pointerdown", this.onPointerDown);
      this.root.removeEventListener("touchstart", this.onTouchStart);
      this.root.removeEventListener("contextmenu", this.onContextMenu);
      this.root.removeEventListener("wheel", this.onWheel);
      this.root.removeEventListener("keydown", this.onKeyDown);
      this.root.removeEventListener("keyup", this.onKeyUp);
      this.root.removeEventListener("focusout", this.onFocusOut);
      this.root.remove();
    }
  }

  private resolveHost(container?: HTMLElement | null): HTMLElement | null {
    if (container !== undefined) return container;
    if (typeof document === "undefined") return null;
    const gameArea =
      typeof document.querySelector === "function"
        ? document.querySelector<HTMLElement>(".game-area")
        : null;
    return gameArea ?? document.body ?? null;
  }

  private isLastStep(): boolean {
    return this.stepIndex >= this.hints.length - 1;
  }

  private currentMode(): FirstPlayTourMode {
    if (this.disposed || this.suppressed) return "hidden";
    return this.status;
  }

  private renderDom(): void {
    if (this.disposed || !this.root) return;
    const mode = this.currentMode();
    const sameMode = mode === this.renderedMode;
    const sameStep =
      this.stepIndex === this.renderedStepIndex &&
      this.bindingsSig === this.renderedBindingsSig;
    if (sameMode && (mode !== "active" || sameStep)) {
      return;
    }

    const showRoot = mode !== "hidden";
    const showCard = mode === "active";
    const showReplay = mode === "dismissed";

    if (!showRoot) {
      this.interceptedKeys.clear();
    }
    if (this.root.hidden !== !showRoot) {
      this.root.hidden = !showRoot;
    }
    if (this.card && this.card.hidden !== !showCard) {
      this.card.hidden = !showCard;
    }
    if (this.replayButton && this.replayButton.hidden !== !showReplay) {
      this.replayButton.hidden = !showReplay;
    }

    if (showCard) {
      const hint = this.hints[this.stepIndex];
      const stepLabel = `Step ${this.stepIndex + 1} of ${this.hints.length}`;
      const isFirst = this.stepIndex === 0;
      const isLast = this.isLastStep();
      const primaryLabel = isLast ? "Finish" : "Next";
      const primaryAction = isLast ? "finish" : "next";

      if (this.card && this.renderedHintId !== hint.id) {
        this.card.dataset.tourHint = hint.id;
        this.renderedHintId = hint.id;
      }
      if (this.stepEl && this.renderedStepLabel !== stepLabel) {
        this.stepEl.textContent = stepLabel;
        this.renderedStepLabel = stepLabel;
      }
      if (this.textEl && this.renderedHintText !== hint.text) {
        this.textEl.textContent = hint.text;
        this.renderedHintText = hint.text;
      }
      if (this.backButton && this.renderedBackDisabled !== isFirst) {
        this.backButton.disabled = isFirst;
        this.renderedBackDisabled = isFirst;
      }
      if (this.primaryButton) {
        if (this.renderedPrimaryLabel !== primaryLabel) {
          this.primaryButton.textContent = primaryLabel;
          this.renderedPrimaryLabel = primaryLabel;
        }
        if (this.renderedPrimaryAction !== primaryAction) {
          this.primaryButton.dataset.tourAction = primaryAction;
          this.renderedPrimaryAction = primaryAction;
        }
      }
      this.renderedStepIndex = this.stepIndex;
      this.renderedBindingsSig = this.bindingsSig;
    }

    this.renderedMode = mode;
  }

  private getActiveElement(): unknown {
    return typeof document !== "undefined" ? document.activeElement : null;
  }

  private isActiveElement(element: HTMLElement | null): boolean {
    return element !== null && this.getActiveElement() === element;
  }

  private hasFocusInCard(): boolean {
    const active = this.getActiveElement();
    if (active === null) return false;
    return (
      active === this.backButton ||
      active === this.primaryButton ||
      active === this.dismissButton ||
      active === this.card
    );
  }

  private isTourButton(target: EventTarget | null): boolean {
    if (target === null) return false;
    return (
      target === this.backButton ||
      target === this.primaryButton ||
      target === this.dismissButton ||
      target === this.replayButton
    );
  }

  private readonly onClick = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this.disposed || this.root?.hidden) return;
    const target = event.target;
    if (!target) return;
    if (this.backButton && target === this.backButton) {
      if (this.backButton.disabled) return;
      const keepFocus = this.isActiveElement(this.backButton);
      this.back();
      if (keepFocus && this.backButton.disabled) {
        this.primaryButton?.focus();
      }
      return;
    }
    if (this.primaryButton && target === this.primaryButton) {
      if (this.isLastStep()) {
        const keepFocus = this.hasFocusInCard() && event.detail === 0;
        this.finish();
        if (keepFocus) this.replayButton?.focus();
      } else {
        this.next();
      }
      return;
    }
    if (this.dismissButton && target === this.dismissButton) {
      const keepFocus = this.hasFocusInCard() && event.detail === 0;
      this.dismiss();
      if (keepFocus) this.replayButton?.focus();
      return;
    }
    if (this.replayButton && target === this.replayButton) {
      const keepFocus =
        this.isActiveElement(this.replayButton) && event.detail === 0;
      this.replay();
      if (keepFocus) this.primaryButton?.focus();
    }
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    event.stopPropagation();
    // Keep mouse clicks from stealing keyboard focus off the playfield.
    event.preventDefault();
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    event.stopPropagation();
  };

  private readonly onTouchStart = (event: TouchEvent): void => {
    event.stopPropagation();
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.stopPropagation();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || this.root?.hidden) return;
    if (!this.isTourButton(event.target)) return;
    if (!isButtonActivationKey(event)) return;
    // Stop Enter/Space from reaching window gameplay bindings (confirm,
    // vehicleBrake, or remapped actions) while preserving native button click.
    event.stopPropagation();
    const token = event.code || event.key;
    if (token) this.interceptedKeys.add(token);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (this.disposed) return;
    const token = event.code || event.key;
    if (!token || !this.interceptedKeys.has(token)) return;
    this.interceptedKeys.delete(token);
    event.stopPropagation();
  };

  private readonly onFocusOut = (event: FocusEvent): void => {
    if (!this.isTourButton(event.relatedTarget)) {
      this.interceptedKeys.clear();
    }
  };
}
