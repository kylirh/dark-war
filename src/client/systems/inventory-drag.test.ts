import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemType } from "../../engine/types";
import { InventoryDrag } from "./inventory-drag";

const item = { index: 0, type: ItemType.PISTOL, rarity: "common" as const };

function pointer(pointerId: number, clientX: number, clientY: number) {
  return {
    pointerId,
    clientX,
    clientY,
    pointerType: "touch",
    button: 0,
    preventDefault: () => {},
  } as unknown as PointerEvent;
}

describe("InventoryDrag", () => {
  let listeners: Map<string, (event: PointerEvent) => void>;
  const fire = (type: string, event: PointerEvent): void =>
    listeners.get(type)?.(event);

  beforeEach(() => {
    listeners = new Map();
    const element = () => ({
      style: {},
      append: () => {},
      remove: () => {},
      getContext: () => null,
    });
    vi.stubGlobal("window", {
      addEventListener: (type: string, run: (event: PointerEvent) => void) =>
        listeners.set(type, run),
      removeEventListener: (type: string) => listeners.delete(type),
    });
    vi.stubGlobal("document", {
      createElement: element,
      body: element(),
      elementFromPoint: () => null,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const start = () => {
    const onDrop = vi.fn();
    const onTap = vi.fn();
    const drag = new InventoryDrag(onDrop, undefined, onTap);
    drag.begin(pointer(2, 40, 700), item, {
      width: 32,
      height: 32,
    } as HTMLCanvasElement);
    return { onDrop, onTap };
  };

  it("ignores a walking finger and still counts the tap", () => {
    const { onDrop, onTap } = start();
    fire("pointermove", pointer(1, 151, 300));
    fire("pointerup", pointer(1, 151, 300));
    expect(onDrop).not.toHaveBeenCalled();
    fire("pointerup", pointer(2, 44, 703));
    expect(onDrop).not.toHaveBeenCalled();
    expect(onTap).toHaveBeenCalledWith(item);
  });

  it("drops what its own finger dragged", () => {
    const { onDrop, onTap } = start();
    fire("pointermove", pointer(2, 100, 600));
    fire("pointerup", pointer(2, 100, 600));
    expect(onDrop).toHaveBeenCalledWith(item, null);
    expect(onTap).not.toHaveBeenCalled();
  });
});
