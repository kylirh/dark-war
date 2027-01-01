/** Shared mouse and touch drag gesture and drop targets for inventory slots. */
import { ItemType, Rarity } from "../../engine/types";

export type DraggedItem = { index: number; type: ItemType; rarity: Rarity };
export type InventoryDiscard = (
  item: DraggedItem,
  destination: "ground" | "trash",
) => void;

const DRAG_SLOP_PX = 5;
/** Fingers wobble more than a mouse during a tap. */
const TOUCH_DRAG_SLOP_PX = 12;

export function createInventoryTrash(label: string): HTMLElement {
  const trash = document.createElement("div");
  trash.className = "inventory-trash";
  trash.dataset.inventoryTrash = "";
  trash.textContent = label;
  trash.setAttribute("aria-label", "Trash. Drag an item here to destroy it.");
  trash.title = "Drag an item here to destroy it";
  return trash;
}

export class InventoryDrag {
  /** The pointer that started the drag. Other fingers may be walking. */
  private gesture: {
    pointerId: number;
    slop: number;
    x: number;
    y: number;
    item: DraggedItem;
    icon: HTMLCanvasElement;
  } | null = null;
  private ghost: HTMLElement | null = null;
  private hover: HTMLElement | null = null;

  constructor(
    private readonly onDrop: (
      item: DraggedItem,
      target: Element | null,
    ) => void,
    private readonly onDragState?: (active: boolean) => void,
    /**
     * A finger lifted without dragging. Browsers send no click for a second
     * finger, so a tap made while walking would otherwise be lost.
     */
    private readonly onTap?: (item: DraggedItem) => void,
  ) {}

  public begin(
    event: PointerEvent,
    item: DraggedItem,
    icon: HTMLCanvasElement,
  ): void {
    if (event.button !== 0) return;
    if (this.gesture && this.gesture.pointerId !== event.pointerId) return;
    this.cancel();
    event.preventDefault();
    this.gesture = {
      pointerId: event.pointerId,
      slop: event.pointerType === "mouse" ? DRAG_SLOP_PX : TOUCH_DRAG_SLOP_PX,
      x: event.clientX,
      y: event.clientY,
      item,
      icon,
    };
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.end);
    window.addEventListener("pointercancel", this.interrupt);
    window.addEventListener("blur", this.cancel);
  }

  public cancel = (): void => {
    this.gesture = null;
    if (this.ghost) {
      this.ghost.remove();
      this.ghost = null;
      this.onDragState?.(false);
    }
    this.highlight(null);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.end);
    window.removeEventListener("pointercancel", this.interrupt);
    window.removeEventListener("blur", this.cancel);
  };

  private interrupt = (event: PointerEvent): void => {
    if (event.pointerId === this.gesture?.pointerId) this.cancel();
  };

  public get active(): boolean {
    return this.gesture !== null;
  }

  private highlight(trash: HTMLElement | null): void {
    if (trash === this.hover) return;
    this.hover?.classList.remove("is-drag-over");
    trash?.classList.add("is-drag-over");
    this.hover = trash;
  }

  private move = (event: PointerEvent): void => {
    if (!this.gesture || event.pointerId !== this.gesture.pointerId) return;
    if (!this.ghost) {
      const { x, y, icon, slop } = this.gesture;
      if (Math.hypot(event.clientX - x, event.clientY - y) < slop) return;
      const canvas = document.createElement("canvas");
      canvas.width = icon.width;
      canvas.height = icon.height;
      canvas.getContext("2d")?.drawImage(icon, 0, 0);
      this.ghost = document.createElement("div");
      this.ghost.className = "inv-cursor-ghost";
      this.ghost.append(canvas);
      document.body.append(this.ghost);
      this.onDragState?.(true);
    }
    this.ghost.style.left = `${event.clientX + 12}px`;
    this.ghost.style.top = `${event.clientY + 12}px`;
    this.highlight(
      document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-inventory-trash]") ?? null,
    );
  };

  private end = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.gesture) return;
    if (event.pointerId !== this.gesture.pointerId) return;
    const { item } = this.gesture;
    const dragged = this.ghost !== null;
    const target = dragged
      ? document.elementFromPoint(event.clientX, event.clientY)
      : null;
    this.cancel();
    if (dragged) this.onDrop(item, target);
    else if (event.pointerType !== "mouse") this.onTap?.(item);
  };
}
