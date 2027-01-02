/**
 * Coverage for the offline first-play controls tour: progression and bounds,
 * local dismissal and reload persistence, blocked storage, explicit replay,
 * remapped bindings, suppression/resumption, per-frame DOM churn, input
 * isolation with InputHandler, focus safety, and disposal.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildFirstPlayHints, FIRST_PLAY_HINT_IDS } from "./first-play-hints";
import {
  FIRST_PLAY_TOUR_STORAGE_KEY,
  FirstPlayTour,
  readFirstPlayTourDismissed,
  writeFirstPlayTourDismissed,
  type FirstPlayTourStorage,
} from "./first-play-tour";
import { InputCallbacks, InputHandler } from "./input";
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_PREFERENCES,
  type UserPreferences,
} from "./preferences";

type ListenerFn = (event: Event) => void;

class FakeWindow {
  private readonly listeners = new Map<string, Set<ListenerFn>>();

  public addEventListener(type: string, listener: ListenerFn): void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add(listener);
  }

  public removeEventListener(type: string, listener: ListenerFn): void {
    this.listeners.get(type)?.delete(listener);
  }

  public fire(event: Event): void {
    const bucket = this.listeners.get(event.type);
    if (!bucket) return;
    for (const listener of [...bucket]) {
      listener(event);
    }
  }

  public dispatchEvent(event: Event): boolean {
    this.fire(event);
    return !event.defaultPrevented;
  }
}

class FakeElement {
  public id = "";
  public className = "";
  public type = "";
  public title = "";
  public isContentEditable = false;
  public parentElement: FakeElement | null = null;
  public readonly children: FakeElement[] = [];
  public readonly attributes = new Map<string, string>();
  public readonly dataset: Record<string, string | undefined>;

  public hiddenWrites = 0;
  public textWrites = 0;
  public disabledWrites = 0;
  public datasetWrites = 0;
  public focusCalls = 0;

  private _hidden = false;
  private _textContent = "";
  private _disabled = false;
  private readonly datasetStore: Record<string, string | undefined> = {};
  private readonly listeners = new Map<string, Set<ListenerFn>>();

  public constructor(
    public readonly tagName: string,
    private readonly onFocus: (element: FakeElement) => void,
  ) {
    this.dataset = new Proxy(this.datasetStore, {
      set: (target, prop: string, value: string | undefined): boolean => {
        target[prop] = value;
        this.datasetWrites += 1;
        return true;
      },
      deleteProperty: (target, prop: string): boolean => {
        delete target[prop];
        this.datasetWrites += 1;
        return true;
      },
    });
  }

  public get hidden(): boolean {
    return this._hidden;
  }

  public set hidden(value: boolean) {
    this._hidden = value;
    this.hiddenWrites += 1;
  }

  public get textContent(): string {
    return this._textContent;
  }

  public set textContent(value: string) {
    this._textContent = value;
    this.textWrites += 1;
  }

  public get disabled(): boolean {
    return this._disabled;
  }

  public set disabled(value: boolean) {
    this._disabled = value;
    this.disabledWrites += 1;
  }

  public get listenerCount(): number {
    let total = 0;
    for (const bucket of this.listeners.values()) {
      total += bucket.size;
    }
    return total;
  }

  public appendChild(child: FakeElement): FakeElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  public remove(): void {
    if (!this.parentElement) return;
    const index = this.parentElement.children.indexOf(this);
    if (index >= 0) this.parentElement.children.splice(index, 1);
    this.parentElement = null;
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  public matches(_selector: string): boolean {
    return false;
  }

  public focus(): void {
    this.focusCalls += 1;
    this.onFocus(this);
  }

  public addEventListener(
    type: string,
    listener: ListenerFn,
    _options?: AddEventListenerOptions | boolean,
  ): void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add(listener);
  }

  public removeEventListener(type: string, listener: ListenerFn): void {
    this.listeners.get(type)?.delete(listener);
  }

  public fire(event: Event): void {
    const bucket = this.listeners.get(event.type);
    if (!bucket) return;
    for (const listener of [...bucket]) {
      listener(event);
    }
  }

  public find(predicate: (el: FakeElement) => boolean): FakeElement | null {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find(predicate);
      if (match) return match;
    }
    return null;
  }

  public allDescendants(): FakeElement[] {
    const nodes: FakeElement[] = [this];
    for (const child of this.children) {
      nodes.push(...child.allDescendants());
    }
    return nodes;
  }
}

interface TestEvent extends Event {
  stopped: boolean;
}

function makeEvent(
  type: string,
  props: Record<string, unknown> = {},
): TestEvent {
  const init = { bubbles: true, cancelable: true };
  const event = new Event(type, init) as TestEvent;
  event.stopped = false;
  const originalStop = event.stopPropagation.bind(event);
  event.stopPropagation = (): void => {
    event.stopped = true;
    originalStop();
  };
  Object.assign(event, props);
  return event;
}

function dispatchBubbling(
  target: FakeElement,
  event: TestEvent,
  win?: FakeWindow,
): TestEvent {
  const desc = { value: target, configurable: true };
  Object.defineProperty(event, "target", desc);
  let current: FakeElement | null = target;
  while (current && !event.stopped) {
    current.fire(event);
    current = current.parentElement;
  }
  if (!event.stopped && win) {
    win.fire(event);
  }
  return event;
}

interface TestDom {
  readonly win: FakeWindow;
  readonly body: FakeElement;
  readonly gameArea: FakeElement;
  activeElement: FakeElement | null;
  totalFocusCalls: number;
  resetWriteCounts(root: FakeElement): void;
  totalWriteCounts(root: FakeElement): number;
}

function setupFakeDom(): TestDom {
  const win = new FakeWindow();
  const dom: TestDom = {
    win,
    body: null as unknown as FakeElement,
    gameArea: null as unknown as FakeElement,
    activeElement: null,
    totalFocusCalls: 0,
    resetWriteCounts(root: FakeElement): void {
      for (const node of root.allDescendants()) {
        node.hiddenWrites = 0;
        node.textWrites = 0;
        node.disabledWrites = 0;
        node.datasetWrites = 0;
      }
    },
    totalWriteCounts(root: FakeElement): number {
      let total = 0;
      for (const node of root.allDescendants()) {
        total +=
          node.hiddenWrites +
          node.textWrites +
          node.disabledWrites +
          node.datasetWrites;
      }
      return total;
    },
  };

  const onFocus = (element: FakeElement): void => {
    dom.activeElement = element;
    dom.totalFocusCalls += 1;
  };
  const body = new FakeElement("body", onFocus);
  const gameArea = new FakeElement("div", onFocus);
  gameArea.className = "game-area";
  body.appendChild(gameArea);
  (dom as { body: FakeElement }).body = body;
  (dom as { gameArea: FakeElement }).gameArea = gameArea;

  vi.stubGlobal("window", win);
  vi.stubGlobal("HTMLElement", FakeElement);
  vi.stubGlobal("document", {
    body,
    get activeElement(): FakeElement | null {
      return dom.activeElement;
    },
    createElement: (tag: string): FakeElement => new FakeElement(tag, onFocus),
    querySelector: (selector: string): FakeElement | null =>
      selector === ".game-area" ? gameArea : null,
  });

  return dom;
}

function createMemoryStorage(): {
  store: Record<string, string>;
  storage: FirstPlayTourStorage;
} {
  const store: Record<string, string> = {};
  const storage: FirstPlayTourStorage = {
    getItem: (key: string): string | null =>
      Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null,
    setItem: (key: string, value: string): void => {
      store[key] = value;
    },
  };
  return { store, storage };
}

function queryTourNodes(gameArea: FakeElement): {
  root: FakeElement;
  card: FakeElement;
  stepEl: FakeElement;
  textEl: FakeElement;
  backButton: FakeElement;
  primaryButton: FakeElement;
  dismissButton: FakeElement;
  replayButton: FakeElement;
} {
  const root = gameArea.find((el) => el.id === "first-play-tour");
  const card = root?.find((el) => el.dataset.tourCard !== undefined);
  const stepEl = root?.find((el) => el.dataset.tourStep !== undefined);
  const textEl = root?.find((el) => el.dataset.tourText !== undefined);
  const backButton = root?.find((el) => el.dataset.tourAction === "back");
  const isPrimary = (el: FakeElement): boolean =>
    el.dataset.tourAction === "next" || el.dataset.tourAction === "finish";
  const primaryButton = root?.find(isPrimary);
  const dismissButton = root?.find((el) => el.dataset.tourAction === "dismiss");
  const replayButton = root?.find((el) => el.dataset.tourAction === "replay");
  if (
    !root ||
    !card ||
    !stepEl ||
    !textEl ||
    !backButton ||
    !primaryButton ||
    !dismissButton ||
    !replayButton
  ) {
    throw new Error("Missing expected first-play tour elements");
  }
  return {
    root,
    card,
    stepEl,
    textEl,
    backButton,
    primaryButton,
    dismissButton,
    replayButton,
  };
}

function click(
  element: FakeElement,
  win?: FakeWindow,
  detail: number = 1,
): TestEvent {
  return dispatchBubbling(element, makeEvent("click", { detail }), win);
}

describe("FirstPlayTour", () => {
  let dom: TestDom;

  beforeEach(() => {
    dom = setupFakeDom();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("progresses through all eight controls within bounds", () => {
    const { storage } = createMemoryStorage();
    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    const nodes = queryTourNodes(dom.gameArea);
    const expected = buildFirstPlayHints(DEFAULT_KEY_BINDINGS);

    // Starts hidden until offline ground play enables it.
    expect(nodes.root.hidden).toBe(true);
    expect(dom.totalFocusCalls).toBe(0);

    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(nodes.root.hidden).toBe(false);
    expect(nodes.card.hidden).toBe(false);
    expect(nodes.replayButton.hidden).toBe(true);
    expect(nodes.backButton.disabled).toBe(true);
    expect(nodes.primaryButton.textContent).toBe("Next");
    expect(nodes.primaryButton.dataset.tourAction).toBe("next");
    expect(dom.totalFocusCalls).toBe(0);

    // Lower bound: Back at step 1 does nothing.
    expect(tour.back()).toBe(false);
    click(nodes.backButton, dom.win);
    expect(tour.getSnapshot().stepIndex).toBe(0);

    // Walk all 8 steps in exact order.
    for (let index = 0; index < expected.length; index++) {
      const hint = expected[index];
      expect(nodes.card.dataset.tourHint).toBe(hint.id);
      expect(nodes.stepEl.textContent).toBe(
        `Step ${index + 1} of ${FIRST_PLAY_HINT_IDS.length}`,
      );
      expect(nodes.textEl.textContent).toBe(hint.text);
      expect(nodes.backButton.disabled).toBe(index === 0);

      const isLast = index === expected.length - 1;
      expect(nodes.primaryButton.textContent).toBe(isLast ? "Finish" : "Next");
      expect(nodes.primaryButton.dataset.tourAction).toBe(
        isLast ? "finish" : "next",
      );

      if (!isLast) {
        click(nodes.primaryButton, dom.win);
      }
    }

    // Upper bound: next() on the final step stays clamped at step 8.
    expect(tour.next()).toBe(false);
    expect(tour.getSnapshot().stepIndex).toBe(expected.length - 1);

    // Back from step 8 steps backward cleanly, then Next returns to step 8.
    click(nodes.backButton, dom.win);
    expect(tour.getSnapshot().stepIndex).toBe(expected.length - 2);
    expect(nodes.primaryButton.textContent).toBe("Next");
    click(nodes.primaryButton, dom.win);
    expect(tour.getSnapshot().stepIndex).toBe(expected.length - 1);
    expect(nodes.primaryButton.textContent).toBe("Finish");

    // Clicking Finish completes the tour and reveals discreet Replay.
    click(nodes.primaryButton, dom.win);
    expect(nodes.root.hidden).toBe(false);
    expect(nodes.card.hidden).toBe(true);
    expect(nodes.replayButton.hidden).toBe(false);
    expect(nodes.replayButton.textContent).toBe("Controls tour");
    expect(readFirstPlayTourDismissed(storage)).toBe(true);
    expect(tour.next()).toBe(false);
    expect(tour.back()).toBe(false);

    tour.dispose();
  });

  it("persists dismissal across reloads independently", () => {
    const { store, storage } = createMemoryStorage();
    store["darkwar-preferences"] = JSON.stringify(DEFAULT_PREFERENCES);
    store["darkwar-save-slot-1"] = '{"version":1}';

    const first = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    first.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const firstNodes = queryTourNodes(dom.gameArea);

    click(firstNodes.primaryButton, dom.win);
    click(firstNodes.primaryButton, dom.win);
    expect(first.getSnapshot().stepIndex).toBe(2);

    click(firstNodes.dismissButton, dom.win);
    expect(firstNodes.card.hidden).toBe(true);
    expect(firstNodes.replayButton.hidden).toBe(false);
    expect(store[FIRST_PLAY_TOUR_STORAGE_KEY]).toBeTruthy();
    expect(store["darkwar-preferences"]).toBe(
      JSON.stringify(DEFAULT_PREFERENCES),
    );
    expect(store["darkwar-save-slot-1"]).toBe('{"version":1}');
    first.dispose();

    // Reload: a new instance reading the same storage stays dismissed.
    const reloaded = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    reloaded.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const reloadedNodes = queryTourNodes(dom.gameArea);
    expect(reloadedNodes.root.hidden).toBe(false);
    expect(reloadedNodes.card.hidden).toBe(true);
    expect(reloadedNodes.replayButton.hidden).toBe(false);
    expect(reloaded.getSnapshot().status).toBe("dismissed");

    reloaded.dispose();
  });

  it("handles blocked, throwing, corrupt, and missing storage safely", () => {
    const throwingStorage: FirstPlayTourStorage = {
      getItem: () => {
        throw new Error("SecurityError: storage blocked");
      },
      setItem: () => {
        throw new Error("QuotaExceededError: storage blocked");
      },
    };

    expect(readFirstPlayTourDismissed(throwingStorage)).toBe(false);
    expect(writeFirstPlayTourDismissed(throwingStorage)).toBe(false);

    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage: throwingStorage,
    });
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const nodes = queryTourNodes(dom.gameArea);
    expect(nodes.card.hidden).toBe(false);

    // Dismiss and Replay still work in-memory when writes fail.
    expect(() => click(nodes.dismissButton, dom.win)).not.toThrow();
    expect(nodes.card.hidden).toBe(true);
    expect(nodes.replayButton.hidden).toBe(false);

    expect(() => click(nodes.replayButton, dom.win)).not.toThrow();
    expect(nodes.card.hidden).toBe(false);
    expect(nodes.stepEl.textContent).toBe("Step 1 of 8");
    tour.dispose();

    // Corrupt JSON falls back to active.
    const { store, storage } = createMemoryStorage();
    store[FIRST_PLAY_TOUR_STORAGE_KEY] = "{not-valid-json";
    expect(readFirstPlayTourDismissed(storage)).toBe(false);
    store[FIRST_PLAY_TOUR_STORAGE_KEY] = JSON.stringify({ dismissed: false });
    expect(readFirstPlayTourDismissed(storage)).toBe(false);

    // Throwing global localStorage getter is guarded.
    const originalStorage = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get(): Storage {
        throw new Error("SecurityError: localStorage getter denied");
      },
    });
    try {
      const fallbackTour = new FirstPlayTour({
        keyBindings: DEFAULT_KEY_BINDINGS,
      });
      fallbackTour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
      expect(fallbackTour.getSnapshot().status).toBe("active");
      expect(() => fallbackTour.dismiss()).not.toThrow();
      expect(fallbackTour.getSnapshot().status).toBe("dismissed");
      fallbackTour.dispose();
    } finally {
      if (originalStorage) {
        Object.defineProperty(globalThis, "localStorage", originalStorage);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }

    // Null storage works in-memory.
    const nullStorageTour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage: null,
    });
    nullStorageTour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(() => nullStorageTour.finish()).not.toThrow();
    expect(nullStorageTour.getSnapshot().status).toBe("dismissed");
    nullStorageTour.dispose();
  });

  it("replays explicitly from step 1 while keeping dismissal", () => {
    const { storage } = createMemoryStorage();
    writeFirstPlayTourDismissed(storage, FIRST_PLAY_TOUR_STORAGE_KEY, true);

    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const nodes = queryTourNodes(dom.gameArea);
    expect(nodes.card.hidden).toBe(true);
    expect(nodes.replayButton.hidden).toBe(false);

    click(nodes.replayButton, dom.win);
    expect(nodes.card.hidden).toBe(false);
    expect(nodes.replayButton.hidden).toBe(true);
    expect(nodes.stepEl.textContent).toBe("Step 1 of 8");
    expect(nodes.card.dataset.tourHint).toBe("move");

    click(nodes.primaryButton, dom.win);
    expect(nodes.stepEl.textContent).toBe("Step 2 of 8");
    tour.dispose();

    // Reloading after an explicit replay still remembers dismissal.
    const reloaded = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    reloaded.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(reloaded.getSnapshot().status).toBe("dismissed");
    expect(queryTourNodes(dom.gameArea).card.hidden).toBe(true);
    expect(queryTourNodes(dom.gameArea).replayButton.hidden).toBe(false);
    reloaded.dispose();
  });

  it("reflects remapped bindings initially and mid-tour", () => {
    const { storage } = createMemoryStorage();
    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const nodes = queryTourNodes(dom.gameArea);
    expect(nodes.textEl.textContent).toBe(
      "Move with W, A, S, D, or right-click to walk.",
    );

    const remapped = {
      ...DEFAULT_KEY_BINDINGS,
      moveUp: "ArrowUp",
      moveLeft: "ArrowLeft",
      moveDown: "ArrowDown",
      moveRight: "ArrowRight",
      pickup: "Mod+KeyG",
      rest: "Shift+KeyR",
      gameMenu: "Backspace",
    };

    tour.sync({ visible: true, keyBindings: remapped });
    expect(tour.getSnapshot().stepIndex).toBe(0);
    expect(nodes.textEl.textContent).toBe(
      "Move with Up Arrow, Left Arrow, Down Arrow, Right Arrow, or right-click to walk.",
    );
    expect(dom.totalFocusCalls).toBe(0);

    click(nodes.primaryButton, dom.win);
    expect(nodes.textEl.textContent).toBe(
      "Press Ctrl / Cmd + G to pick up items, or right-click one.",
    );

    // Step to rest (step 7) and cancel (step 8).
    for (let i = 0; i < 5; i++) click(nodes.primaryButton, dom.win);
    expect(nodes.textEl.textContent).toBe(
      "Press Shift + R to rest and recover, or again to stop.",
    );
    click(nodes.primaryButton, dom.win);
    expect(nodes.textEl.textContent).toBe(
      "Press Backspace to cancel or open the game menu.",
    );

    tour.dispose();
  });

  it("suspends and resumes while never showing online", () => {
    const { storage } = createMemoryStorage();
    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    const nodes = queryTourNodes(dom.gameArea);

    // Online / non-game screens keep visible=false: never shows.
    for (let frame = 0; frame < 5; frame++) {
      tour.sync({ visible: false, keyBindings: DEFAULT_KEY_BINDINGS });
      expect(nodes.root.hidden).toBe(true);
      expect(nodes.card.hidden).toBe(true);
      expect(nodes.replayButton.hidden).toBe(true);
    }

    // Enter offline ground play and advance to step 4 (tool-use).
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    click(nodes.primaryButton, dom.win);
    click(nodes.primaryButton, dom.win);
    click(nodes.primaryButton, dom.win);
    expect(nodes.stepEl.textContent).toBe("Step 4 of 8");
    expect(nodes.card.dataset.tourHint).toBe("tool-use");

    // Suppress for menu/dialogue/intro/death/flight.
    tour.sync({ visible: false, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(nodes.root.hidden).toBe(true);
    expect(nodes.card.hidden).toBe(true);
    expect(nodes.replayButton.hidden).toBe(true);
    expect(tour.getSnapshot().stepIndex).toBe(3);

    // Resume offline ground play: restores step 4 without stealing focus.
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(nodes.root.hidden).toBe(false);
    expect(nodes.card.hidden).toBe(false);
    expect(nodes.stepEl.textContent).toBe("Step 4 of 8");
    expect(nodes.card.dataset.tourHint).toBe("tool-use");
    expect(dom.totalFocusCalls).toBe(0);

    // Suppress while dismissed hides Replay too; resuming restores Replay.
    click(nodes.dismissButton, dom.win);
    expect(nodes.replayButton.hidden).toBe(false);
    tour.sync({ visible: false, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(nodes.root.hidden).toBe(true);
    expect(nodes.replayButton.hidden).toBe(true);
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    expect(nodes.root.hidden).toBe(false);
    expect(nodes.card.hidden).toBe(true);
    expect(nodes.replayButton.hidden).toBe(false);

    tour.dispose();
  });

  it("avoids per-frame DOM churn when state is unchanged", () => {
    const { storage } = createMemoryStorage();
    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    const nodes = queryTourNodes(dom.gameArea);

    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    dom.resetWriteCounts(nodes.root);

    for (let frame = 0; frame < 60; frame++) {
      tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    }
    expect(dom.totalWriteCounts(nodes.root)).toBe(0);

    // Dismissed steady state: 0 writes per frame.
    tour.dismiss();
    dom.resetWriteCounts(nodes.root);
    for (let frame = 0; frame < 60; frame++) {
      tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    }
    expect(dom.totalWriteCounts(nodes.root)).toBe(0);

    // Suppressed steady state: 0 writes per frame.
    tour.sync({ visible: false, keyBindings: DEFAULT_KEY_BINDINGS });
    dom.resetWriteCounts(nodes.root);
    for (let frame = 0; frame < 60; frame++) {
      tour.sync({ visible: false, keyBindings: DEFAULT_KEY_BINDINGS });
    }
    expect(dom.totalWriteCounts(nodes.root)).toBe(0);

    tour.dispose();
  });

  it("isolates pointer, touch, and wheel input from playfield", () => {
    const { storage } = createMemoryStorage();
    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const nodes = queryTourNodes(dom.gameArea);

    const leaked = vi.fn();
    for (const type of [
      "click",
      "mousedown",
      "pointerdown",
      "touchstart",
      "contextmenu",
      "wheel",
    ]) {
      dom.gameArea.addEventListener(type, leaked);
    }

    const down = dispatchBubbling(
      nodes.primaryButton,
      makeEvent("mousedown", { button: 0 }),
      dom.win,
    );
    expect(down.stopped).toBe(true);
    expect(down.defaultPrevented).toBe(true);

    const ptr = dispatchBubbling(
      nodes.primaryButton,
      makeEvent("pointerdown", { pointerType: "touch" }),
      dom.win,
    );
    expect(ptr.stopped).toBe(true);
    expect(ptr.defaultPrevented).toBe(false);

    const touch = dispatchBubbling(
      nodes.primaryButton,
      makeEvent("touchstart"),
      dom.win,
    );
    expect(touch.stopped).toBe(true);
    expect(touch.defaultPrevented).toBe(false);

    const ctxEvent = makeEvent("contextmenu");
    const ctx = dispatchBubbling(nodes.card, ctxEvent, dom.win);
    expect(ctx.stopped).toBe(true);
    expect(ctx.defaultPrevented).toBe(true);

    const wheel = dispatchBubbling(nodes.card, makeEvent("wheel"), dom.win);
    expect(wheel.stopped).toBe(true);

    const clicked = click(nodes.primaryButton, dom.win);
    expect(clicked.stopped).toBe(true);
    expect(tour.getSnapshot().stepIndex).toBe(1);
    expect(leaked).not.toHaveBeenCalled();

    tour.dispose();
  });

  it("isolates keyboard button activation from InputHandler", () => {
    const { storage } = createMemoryStorage();
    const preferences: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
    };
    const callbacks: InputCallbacks = {
      onUpdateVelocity: vi.fn(),
      onFire: vi.fn(),
      onInteract: vi.fn(),
      onOpenCalloutComposer: vi.fn(),
      onPickup: vi.fn(),
      onWait: vi.fn(),
      onReload: vi.fn(),
      onToggleCTDM: vi.fn(),
      onToggleMatterManipulator: vi.fn(),
      onBuildAction: vi.fn(() => false),
      onCancelBuild: vi.fn(() => false),
      onPrototypeLower: vi.fn(() => false),
      onPrototypeRaise: vi.fn(() => false),
      onOpenCommandPrompt: vi.fn(),
      onResumePause: vi.fn(),
      onNewGame: vi.fn(),
      onSave: vi.fn(),
      onLoad: vi.fn(),
      onSelectWeapon: vi.fn(),
      onSelectInventorySlot: vi.fn(),
      onOpenInventory: vi.fn(),
      onCycleSlot: vi.fn(),
    };
    // InputHandler checks document.body.classList.contains("imb-modal-open").
    const classList = { contains: (): boolean => false };
    Object.assign(dom.body, { classList });
    const input = new InputHandler(callbacks, () => preferences);

    const tour = new FirstPlayTour({
      keyBindings: preferences.keyBindings,
      storage,
    });
    tour.sync({ visible: true, keyBindings: preferences.keyBindings });
    const nodes = queryTourNodes(dom.gameArea);

    // Focus Next button and press Space (default vehicleBrake) and Enter (default confirm).
    nodes.primaryButton.focus();
    const spaceDown = dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keydown", {
        key: " ",
        code: "Space",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
      dom.win,
    );
    expect(spaceDown.stopped).toBe(true);
    expect(spaceDown.defaultPrevented).toBe(false);
    expect(input.driveControls().brake).toBe(false);

    const spaceUp = dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keyup", { key: " ", code: "Space" }),
      dom.win,
    );
    expect(spaceUp.stopped).toBe(true);

    const enterDown = dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keydown", {
        key: "Enter",
        code: "Enter",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
      dom.win,
    );
    expect(enterDown.stopped).toBe(true);
    expect(enterDown.defaultPrevented).toBe(false);
    dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keyup", { key: "Enter", code: "Enter" }),
      dom.win,
    );

    // Even when gameplay bindings are remapped onto Space or Enter, activating
    // a focused tour button does not trigger gameplay actions.
    preferences.keyBindings.pickup = "Space";
    preferences.keyBindings.moveUp = "Enter";
    dispatchBubbling(
      nodes.dismissButton,
      makeEvent("keydown", {
        key: " ",
        code: "Space",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
      dom.win,
    );
    dispatchBubbling(
      nodes.dismissButton,
      makeEvent("keyup", { key: " ", code: "Space" }),
      dom.win,
    );
    dispatchBubbling(
      nodes.dismissButton,
      makeEvent("keydown", {
        key: "Enter",
        code: "Enter",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
      dom.win,
    );
    dispatchBubbling(
      nodes.dismissButton,
      makeEvent("keyup", { key: "Enter", code: "Enter" }),
      dom.win,
    );
    expect(callbacks.onPickup).not.toHaveBeenCalled();
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();

    // Non-activation gameplay keys (no global tour hotkeys) still work normally.
    preferences.keyBindings.moveUp = "KeyW";
    preferences.keyBindings.pickup = "KeyG";
    dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keydown", {
        key: "w",
        code: "KeyW",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
      dom.win,
    );
    dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keydown", {
        key: "g",
        code: "KeyG",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
      dom.win,
    );
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledWith(0, -225);
    expect(callbacks.onPickup).toHaveBeenCalledTimes(1);

    // Keyboard activation moves focus cleanly when the focused button hides or disables.
    click(nodes.primaryButton, dom.win, 0);
    nodes.backButton.focus();
    click(nodes.backButton, dom.win, 0);
    expect(nodes.backButton.disabled).toBe(true);
    expect(dom.activeElement).toBe(nodes.primaryButton);

    nodes.dismissButton.focus();
    click(nodes.dismissButton, dom.win, 0);
    expect(dom.activeElement).toBe(nodes.replayButton);

    click(nodes.replayButton, dom.win, 0);
    expect(dom.activeElement).toBe(nodes.primaryButton);

    // Releasing a previously held brake over a focused button still releases.
    dom.win.fire(
      makeEvent("keydown", {
        key: " ",
        code: "Space",
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
      }),
    );
    expect(input.driveControls().brake).toBe(true);
    nodes.primaryButton.focus();
    dispatchBubbling(
      nodes.primaryButton,
      makeEvent("keyup", { key: " ", code: "Space" }),
      dom.win,
    );
    expect(input.driveControls().brake).toBe(false);

    tour.dispose();
    input.dispose();
  });

  it("disposes all DOM elements and listeners cleanly", () => {
    const { storage } = createMemoryStorage();
    const tour = new FirstPlayTour({
      keyBindings: DEFAULT_KEY_BINDINGS,
      storage,
    });
    tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
    const nodes = queryTourNodes(dom.gameArea);
    expect(nodes.root.listenerCount).toBeGreaterThan(0);
    expect(nodes.root.parentElement).toBe(dom.gameArea);

    tour.dispose();
    expect(nodes.root.listenerCount).toBe(0);
    expect(nodes.root.parentElement).toBeNull();
    expect(dom.gameArea.children).toHaveLength(0);

    // Repeated dispose and post-dispose operations are safe no-ops.
    expect(() => {
      tour.dispose();
      tour.sync({ visible: true, keyBindings: DEFAULT_KEY_BINDINGS });
      tour.next();
      tour.back();
      tour.dismiss();
      tour.finish();
      tour.replay();
    }).not.toThrow();
  });
});
