/** Shared mouse and touch drag gesture and drop targets for inventory slots. */
import { ItemType, Rarity } from "../../engine/types";

export type DraggedItem = { index: number; type: ItemType; rarity: Rarity };
export type InventoryDiscard = (
  item: DraggedItem,
  destination: "ground" | "trash",
) => void;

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
  private gesture: {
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
  ) {}

  public begin(
    event: PointerEvent,
    item: DraggedItem,
    icon: HTMLCanvasElement,
  ): void {
    if (event.button !== 0) return;
    this.cancel();
    event.preventDefault();
    this.gesture = { x: event.clientX, y: event.clientY, item, icon };
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.end);
    window.addEventListener("pointercancel", this.cancel);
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
    window.removeEventListener("pointercancel", this.cancel);
    window.removeEventListener("blur", this.cancel);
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
    if (!this.gesture) return;
    if (!this.ghost) {
      const { x, y, icon } = this.gesture;
      if (Math.hypot(event.clientX - x, event.clientY - y) < 5) return;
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
    if (event.button !== 0) return;
    const item = this.ghost ? this.gesture?.item : undefined;
    const target = item
      ? document.elementFromPoint(event.clientX, event.clientY)
      : null;
    this.cancel();
    if (item) this.onDrop(item, target);
  };
}
