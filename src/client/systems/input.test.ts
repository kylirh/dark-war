/** Exercise physical-key routing, remapping, typing isolation, and movement release. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InputCallbacks, InputHandler } from "./input";
import {
  bindingFromEvent,
  DEFAULT_KEY_BINDINGS,
  DEFAULT_PREFERENCES,
  KEY_BINDING_DEFINITIONS,
  keyBindingContext,
  matchesBinding,
  UserPreferences,
} from "./preferences";

class FakeElement {
  public isContentEditable = false;
  public constructor(private readonly editable = false) {}
  public matches(): boolean {
    return this.editable;
  }
}

function key(
  code: string,
  modifiers: Partial<KeyboardEvent> = {},
): KeyboardEvent {
  return Object.assign(
    new Event("keydown", { cancelable: true }),
    {
      code,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      repeat: false,
    },
    modifiers,
  ) as KeyboardEvent;
}

describe("keyboard routing", () => {
  let surface: EventTarget;
  let doc: EventTarget & {
    body: { classList: { contains: () => boolean } };
    hidden: boolean;
  };
  let preferences: UserPreferences;
  let callbacks: InputCallbacks;
  let input: InputHandler;
  let modal: boolean;
  let blocked: boolean;
  beforeEach(() => {
    surface = new EventTarget();
    preferences = {
      ...DEFAULT_PREFERENCES,
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
    };
    modal = false;
    blocked = false;
    doc = Object.assign(new EventTarget(), {
      body: { classList: { contains: (): boolean => modal } },
      hidden: false,
    });
    vi.stubGlobal("window", surface);
    vi.stubGlobal("HTMLElement", FakeElement);
    vi.stubGlobal("document", doc);
    callbacks = {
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
      onPrototypeLower: vi.fn(),
      onPrototypeRaise: vi.fn(),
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
    input = new InputHandler(
      callbacks,
      () => preferences,
      () => blocked,
    );
  });
  afterEach(() => {
    input.dispose();
    vi.unstubAllGlobals();
  });

  it("defines one binding per action and distinct defaults in each input context", () => {
    expect(KEY_BINDING_DEFINITIONS.map((entry) => entry.action).sort()).toEqual(
      Object.keys(DEFAULT_KEY_BINDINGS).sort(),
    );
    for (const name of ["flight", "build", "ground"] as const) {
      const context = KEY_BINDING_DEFINITIONS.filter(
        ({ action }) => keyBindingContext(action) === name,
      );
      expect(context.length).toBeGreaterThan(0);
      expect(
        new Set(context.map(({ action }) => DEFAULT_KEY_BINDINGS[action])).size,
      ).toBe(context.length);
    }
  });

  it("lets consumed build shortcuts win and otherwise falls back to ground keys", () => {
    surface.dispatchEvent(key("KeyR"));
    expect(callbacks.onBuildAction).toHaveBeenCalledWith("buildRotate");
    expect(callbacks.onReload).toHaveBeenCalledOnce();

    vi.mocked(callbacks.onBuildAction).mockReturnValue(true);
    surface.dispatchEvent(key("KeyR"));
    surface.dispatchEvent(key("KeyQ"));
    expect(callbacks.onReload).toHaveBeenCalledOnce();
    expect(callbacks.onBuildAction).toHaveBeenLastCalledWith("buildMode");

    surface.dispatchEvent(key("KeyR", { repeat: true }));
    expect(callbacks.onBuildAction).toHaveBeenCalledTimes(3);

    preferences.keyBindings.buildRotate = "KeyV";
    surface.dispatchEvent(key("KeyV"));
    expect(callbacks.onBuildAction).toHaveBeenLastCalledWith("buildRotate");
    modal = true;
    surface.dispatchEvent(key("KeyX"));
    expect(callbacks.onBuildAction).toHaveBeenCalledTimes(4);
  });

  it("cancels build mode on Escape before opening the game menu", () => {
    vi.mocked(callbacks.onCancelBuild).mockReturnValueOnce(true);
    surface.dispatchEvent(key("Escape"));
    expect(callbacks.onOpenInventory).not.toHaveBeenCalled();
    surface.dispatchEvent(key("Escape"));
    expect(callbacks.onOpenInventory).toHaveBeenCalledWith("game");
    expect(callbacks.onCancelBuild).toHaveBeenCalledTimes(2);
  });

  it("routes modifiers separately and never moves on a save shortcut", () => {
    surface.dispatchEvent(key("KeyS", { ctrlKey: true }));
    expect(callbacks.onSave).toHaveBeenCalledOnce();
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();
    surface.dispatchEvent(key("KeyT", { shiftKey: true }));
    surface.dispatchEvent(key("KeyT"));
    expect(callbacks.onOpenCalloutComposer).toHaveBeenNthCalledWith(
      1,
      "thought",
    );
    expect(callbacks.onOpenCalloutComposer).toHaveBeenNthCalledWith(
      2,
      "speech",
    );
    expect(bindingFromEvent(key("ShiftLeft", { shiftKey: true }))).toBeNull();
    expect(
      matchesBinding(key("KeyS", { metaKey: true }), "save", preferences),
    ).toBe(true);
  });

  it("remaps rest, hotbar, inventory, and commands without hardcoded fallbacks", () => {
    preferences.keyBindings.rest = "KeyZ";
    preferences.keyBindings.slot12 = "KeyX";
    preferences.keyBindings.inventory = "KeyI";
    preferences.keyBindings.commandPrompt = "Backquote";
    for (const code of ["KeyH", "Equal", "KeyE", "Slash"])
      surface.dispatchEvent(key(code));
    expect(callbacks.onWait).not.toHaveBeenCalled();
    expect(callbacks.onOpenInventory).not.toHaveBeenCalled();
    for (const code of ["KeyZ", "KeyX", "KeyI", "Backquote"])
      surface.dispatchEvent(key(code));
    expect(callbacks.onWait).toHaveBeenCalledOnce();
    expect(callbacks.onSelectInventorySlot).toHaveBeenCalledWith(11);
    expect(callbacks.onOpenInventory).toHaveBeenCalledWith("inventory");
    expect(callbacks.onOpenCommandPrompt).toHaveBeenCalledOnce();
  });

  it("releases held movement even after modifiers change or input becomes blocked", () => {
    surface.dispatchEvent(key("KeyW"));
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, -225);
    blocked = true;
    modal = true;
    const release = new Event("keyup");
    Object.assign(release, { code: "KeyW", ctrlKey: true });
    surface.dispatchEvent(release);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
  });

  it("does not repeat toggles and resets on blur or opening the prompt", () => {
    surface.dispatchEvent(key("KeyH", { repeat: true }));
    expect(callbacks.onWait).not.toHaveBeenCalled();
    surface.dispatchEvent(key("KeyW"));
    surface.dispatchEvent(key("Slash"));
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
    surface.dispatchEvent(key("KeyD"));
    surface.dispatchEvent(new Event("blur"));
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
  });

  function focusIn(target: object): Event {
    const event = new Event("focusin");
    Object.defineProperty(event, "target", { value: target });
    return event;
  }

  const contentEditable = new FakeElement();
  contentEditable.isContentEditable = true;

  it.each([
    ["a form field", new FakeElement(true)],
    ["editable content", contentEditable],
  ])("releases held movement when %s gains focus", (_, target) => {
    surface.dispatchEvent(key("KeyW"));
    surface.dispatchEvent(focusIn(target));
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
    expect(input.driveControls().throttle).toBe(0);
  });

  it("releases a held brake without any movement key", () => {
    surface.dispatchEvent(key("Space"));
    expect(input.driveControls().brake).toBe(true);
    surface.dispatchEvent(focusIn(new FakeElement(true)));
    expect(input.driveControls().brake).toBe(false);
  });

  it("does nothing on focus when no input is held", () => {
    surface.dispatchEvent(focusIn(new FakeElement(true)));
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();
  });

  it("keeps held movement when focus moves elsewhere", () => {
    surface.dispatchEvent(key("KeyW"));
    for (const target of [new FakeElement(), surface])
      surface.dispatchEvent(focusIn(target));
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, -225);
    expect(input.driveControls().throttle).toBe(1);
  });

  it("stops listening for focus after disposal", () => {
    surface.dispatchEvent(key("KeyW"));
    input.dispose();
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
    surface.dispatchEvent(focusIn(new FakeElement(true)));
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);
  });

  it("releases held diagonal and brake once on disposal", () => {
    surface.dispatchEvent(key("KeyW"));
    surface.dispatchEvent(key("KeyD"));
    surface.dispatchEvent(key("Space"));
    expect(input.driveControls()).toEqual({
      throttle: 1,
      steer: 1,
      brake: true,
    });
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);

    input.dispose();
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(3);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: false,
    });

    input.dispose();
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(3);

    surface.dispatchEvent(key("KeyA"));
    surface.dispatchEvent(key("Space"));
    const release = new Event("keyup");
    Object.assign(release, { code: "KeyW" });
    surface.dispatchEvent(release);
    surface.dispatchEvent(new Event("blur"));
    surface.dispatchEvent(focusIn(new FakeElement(true)));
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(3);
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: false,
    });
  });

  it("releases a held brake alone on disposal with one zero velocity", () => {
    surface.dispatchEvent(key("Space"));
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: true,
    });
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();

    input.dispose();
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(1);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: false,
    });

    input.dispose();
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(1);
  });

  it("stays silent on idle and repeated disposal", () => {
    input.dispose();
    input.dispose();
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: false,
    });
  });

  function setHidden(hidden: boolean): void {
    doc.hidden = hidden;
    doc.dispatchEvent(new Event("visibilitychange"));
  }

  it("keeps held movement and brake when visibility changes while visible", () => {
    surface.dispatchEvent(key("KeyW"));
    surface.dispatchEvent(key("KeyD"));
    surface.dispatchEvent(key("Space"));
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);

    setHidden(false);
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);
    expect(input.driveControls()).toEqual({
      throttle: 1,
      steer: 1,
      brake: true,
    });
  });

  it("releases held diagonal movement and brake once on hidden without extra stops or return input", () => {
    surface.dispatchEvent(key("KeyW"));
    surface.dispatchEvent(key("KeyD"));
    surface.dispatchEvent(key("Space"));
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);

    setHidden(true);
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(3);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: false,
    });

    setHidden(true);
    surface.dispatchEvent(new Event("blur"));
    setHidden(false);
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(3);
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: 0,
      brake: false,
    });

    surface.dispatchEvent(key("KeyA"));
    surface.dispatchEvent(key("Space"));
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(4);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(-225, 0);
    expect(input.driveControls()).toEqual({
      throttle: 0,
      steer: -1,
      brake: true,
    });
  });

  it("does nothing on visibilitychange to hidden when idle", () => {
    setHidden(true);
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();
  });

  it("stops listening for visibilitychange after disposal", () => {
    const removeSpy = vi.spyOn(doc, "removeEventListener");
    input.dispose();
    expect(removeSpy).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
    setHidden(true);
    expect(callbacks.onUpdateVelocity).not.toHaveBeenCalled();
  });

  it("works with a headless document double lacking event listener methods", () => {
    input.dispose();
    vi.stubGlobal("document", {
      body: { classList: { contains: (): boolean => modal } },
    });
    input = new InputHandler(
      callbacks,
      () => preferences,
      () => blocked,
    );
    surface.dispatchEvent(key("KeyW"));
    input.dispose();
    expect(callbacks.onUpdateVelocity).toHaveBeenCalledTimes(2);
    expect(callbacks.onUpdateVelocity).toHaveBeenLastCalledWith(0, 0);
  });

  it("ignores world shortcuts while typing or while another surface owns input", () => {
    const event = key("KeyH");
    Object.defineProperty(event, "target", { value: new FakeElement(true) });
    surface.dispatchEvent(event);
    blocked = true;
    surface.dispatchEvent(key("Slash"));
    expect(callbacks.onWait).not.toHaveBeenCalled();
    expect(callbacks.onOpenCommandPrompt).not.toHaveBeenCalled();
  });
});
