import {
  createInventoryTrash,
  DraggedItem,
  InventoryDiscard,
  InventoryDrag,
} from "./inventory-drag";
import {
  slotBindingLabel,
  KeyBindingAction,
  keyCodeToLabel,
  UserPreferences,
} from "./preferences";
import {
  INVENTORY_BAR_SIZE,
  ItemType,
  Player,
  Rarity,
} from "../../engine/types";
import {
  SPRITE_COORDS,
  SPRITE_SIZE,
  itemSpriteKey,
} from "../../engine/config/sprites";
import { isPlaceableItem } from "../../engine/content/block-defs";
import {
  getSlotActions,
  getSlotDisplayCount,
  getSlotLabel,
} from "../../engine/utils/inventory";
import { isRankedItem } from "../../engine/utils/equipment";
import { escapeHtml } from "./html-escape";
import { isTouchDevice } from "./touch-device";

const ICON_SIZE = 32;
const TOUCH_TIP_MS = 1600;
const SPRITESHEET_URL = "assets/img/sprites.png";

export function renderInventoryTooltipHtml(
  label: string,
  count: number | null | undefined,
  slotType: ItemType,
  actions: string[],
  ctdmEnabled: boolean,
): string {
  let html = `<div class="inv-tip-name">${escapeHtml(label)}</div>`;
  if (count !== null && count !== undefined) {
    html += `<div class="inv-tip-count">Count: ${count}</div>`;
  }
  if (slotType === ItemType.CTDM) {
    const status = ctdmEnabled ? "ON" : "OFF";
    html += `<div class="inv-tip-count">Status: ${status}</div>`;
  }
  if (actions.length > 0) {
    html += `<div class="inv-tip-actions">${actions.map((a) => escapeHtml(a)).join("<br>")}</div>`;
  }
  return html;
}

/** Everything a slot shows, as one comparable value. */
function slotKey(player: Player, index: number): string {
  const slot = player.inventorySlots[index];
  const type = slot?.type ?? null;
  return [
    type,
    slot?.rarity,
    player.selectedBarSlot === index,
    player.matterManipulatorActive,
    type && getSlotDisplayCount(player, index),
    type === ItemType.PISTOL && player.ammo,
    type === ItemType.LASER_PISTOL && player.laserCharge,
    type === ItemType.LASER_PISTOL && player.laserChargeMax,
  ].join("|");
}

export class InventoryBar {
  private readonly drawnKeys: string[] = [];
  private container: HTMLElement;
  private slots: HTMLElement[] = [];
  private tooltipEl: HTMLElement;
  private spriteSheet: HTMLImageElement | null = null;
  private pendingRender: Player | null = null;

  private readonly trash = createInventoryTrash("Trash");
  private readonly drag = new InventoryDrag(
    (item, target) => this.finishDrag(item, target),
    (active) => {
      this.trash.hidden = !active;
      if (active) this.hideTooltip();
    },
    (item) => this.touchSlot(item.index),
  );
  private skipClick = false;

  constructor() {
    this.container = this.buildContainer();
    this.tooltipEl = this.buildTooltip();
    document.body.appendChild(this.tooltipEl);

    this.loadSpriteSheet();
  }

  /** Refresh hotbar hints after a binding change. */
  public setPreferences(preferences: UserPreferences): void {
    this.slots.forEach((slot, index) => {
      const label = slot.querySelector<HTMLElement>(".inv-slot-key");
      if (label)
        label.textContent = keyCodeToLabel(
          preferences.keyBindings[`slot${index + 1}` as KeyBindingAction],
        );
    });
  }

  private buildContainer(): HTMLElement {
    const bar = document.createElement("div");
    bar.id = "inventory-bar";
    bar.className = "inventory-bar";

    for (let i = 0; i < INVENTORY_BAR_SIZE; i++) {
      const slot = this.buildSlot(i);
      this.slots.push(slot);
      bar.appendChild(slot);
    }

    this.trash.hidden = true;
    bar.append(this.trash);

    // Float over the game canvas — inserted as last child of .game-area
    // (position: absolute anchors it to .game-area which has position: relative)
    const gameArea = document.querySelector(".game-area");
    if (gameArea) {
      gameArea.appendChild(bar);
    } else {
      document.body.appendChild(bar);
    }

    return bar;
  }

  private buildSlot(index: number): HTMLElement {
    const slot = document.createElement("div");
    slot.className = "inv-slot";
    slot.dataset.slot = String(index);
    slot.dataset.inventoryIndex = String(index);

    const keyLabel = document.createElement("span");
    keyLabel.className = "inv-slot-key";
    keyLabel.textContent = slotBindingLabel(index);

    const icon = document.createElement("canvas");
    icon.className = "inv-slot-icon";
    icon.width = ICON_SIZE;
    icon.height = ICON_SIZE;

    const count = document.createElement("span");
    count.className = "inv-slot-count";

    const bar = document.createElement("div");
    bar.className = "inv-slot-bar";
    const barFill = document.createElement("div");
    barFill.className = "inv-slot-bar-fill";
    bar.appendChild(barFill);

    slot.appendChild(keyLabel);
    slot.appendChild(icon);
    slot.appendChild(count);
    slot.appendChild(bar);

    slot.addEventListener("mouseenter", () => this.showTooltip(slot, index));
    slot.addEventListener("mouseleave", () => this.hideTooltip());
    // An empty slot has nothing to drag, so it answers a finger by itself.
    slot.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "mouse" && !this.drag.active) this.touchSlot(index);
    });
    slot.addEventListener("pointerdown", (e) => {
      this.skipClick = false;
      const item = this._lastPlayer?.inventorySlots[index];
      if (item?.type)
        this.drag.begin(
          e,
          {
            index,
            type: item.type,
            rarity: item.rarity ?? "common",
          },
          icon,
        );
    });
    slot.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!this.skipClick) this.onSlotClick?.(index);
      this.skipClick = false;
    });

    return slot;
  }

  private buildTooltip(): HTMLElement {
    const tip = document.createElement("div");
    tip.id = "inv-tooltip";
    tip.className = "inv-tooltip";
    tip.style.display = "none";
    return tip;
  }

  private loadSpriteSheet(): void {
    const img = new Image();
    img.src = SPRITESHEET_URL;
    img.onload = () => {
      this.spriteSheet = img;
      if (this.pendingRender) {
        this.render(this.pendingRender);
        this.pendingRender = null;
      }
    };
  }

  public onInventorySwap: ((from: number, to: number) => void) | null = null;
  public onInventoryDiscard: InventoryDiscard | null = null;

  private finishDrag(item: DraggedItem, target: Element | null): void {
    this.skipClick = true;
    const current = this._lastPlayer?.inventorySlots[item.index];
    if (
      current?.type !== item.type ||
      (current.rarity ?? "common") !== item.rarity
    )
      return;
    const slot = target?.closest<HTMLElement>("[data-inventory-index]");
    if (slot) {
      this.onInventorySwap?.(item.index, Number(slot.dataset.inventoryIndex));
    } else if (target?.closest("[data-inventory-trash]")) {
      this.onInventoryDiscard?.(item, "trash");
    } else if (!target?.closest("#inventory-bar")) {
      this.onInventoryDiscard?.(item, "ground");
    }
  }

  public onSlotClick: ((index: number) => void) | null = null;

  /** Browsers send a click after some touches but not others, so skip it. */
  private touchSlot(index: number): void {
    this.skipClick = true;
    this.onSlotClick?.(index);
  }

  public render(player: Player): void {
    if (!this.spriteSheet) {
      this.pendingRender = player;
      return;
    }

    for (let i = 0; i < INVENTORY_BAR_SIZE; i++) {
      // Redrawing twelve canvases every frame costs a phone more than the
      // world itself, so a slot is drawn only when something in it changed.
      const key = slotKey(player, i);
      if (key === this.drawnKeys[i]) continue;
      this.drawnKeys[i] = key;
      this.renderSlot(player, i);
    }
  }

  /** The drawn icon of a slot, for showing the selected item elsewhere. */
  public getSlotIcon(index: number): HTMLCanvasElement | null {
    return this.slots[index]?.querySelector("canvas") ?? null;
  }

  private renderSlot(player: Player, index: number): void {
    const slotEl = this.slots[index];
    if (!slotEl) return;

    const slot = player.inventorySlots[index];
    const isSelected = player.selectedBarSlot === index;

    slotEl.classList.toggle("selected", isSelected);
    slotEl.classList.toggle("empty", !slot?.type);
    slotEl.dataset.rarity = isRankedItem(slot?.type ?? null)
      ? (slot.rarity ?? "common")
      : "";
    // While the Matter Manipulator is active, grey out anything it can't place
    // so the player can see at a glance what's buildable.
    const unplaceable =
      player.matterManipulatorActive &&
      !!slot?.type &&
      !isPlaceableItem(slot.type);
    slotEl.classList.toggle("mm-unplaceable", unplaceable);

    const iconCanvas = slotEl.querySelector(
      ".inv-slot-icon",
    ) as HTMLCanvasElement;
    const ctx = iconCanvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, ICON_SIZE, ICON_SIZE);

    if (slot?.type) {
      this.drawSprite(ctx, slot.type, slot.rarity);
    }

    // Count badge
    const countEl = slotEl.querySelector(".inv-slot-count") as HTMLElement;
    const count = slot?.type ? getSlotDisplayCount(player, index) : null;
    if (count !== null && count !== undefined) {
      countEl.textContent = String(count);
      countEl.style.display = "";
    } else {
      countEl.textContent = "";
      countEl.style.display = "none";
    }

    // Charge / health bar
    const barFill = slotEl.querySelector(".inv-slot-bar-fill") as HTMLElement;
    if (slot?.type === ItemType.PISTOL) {
      const pct = Math.max(0, Math.min(1, player.ammo / 12));
      barFill.style.width = `${pct * 100}%`;
      barFill.style.setProperty("--bar-color", "#1d8f8f");
      barFill.parentElement!.style.display = "";
    } else if (slot?.type === ItemType.LASER_PISTOL) {
      const pct = Math.max(
        0,
        Math.min(1, player.laserCharge / player.laserChargeMax),
      );
      barFill.style.width = `${pct * 100}%`;
      barFill.style.setProperty("--bar-color", "#ee5547");
      barFill.parentElement!.style.display = "";
    } else {
      barFill.style.width = "0";
      barFill.parentElement!.style.display = "none";
    }
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    itemType: ItemType,
    rarity?: Rarity,
  ): void {
    if (!this.spriteSheet) return;

    const coords = SPRITE_COORDS[itemSpriteKey(itemType, rarity)];
    if (!coords) return;

    const srcX = coords.x * SPRITE_SIZE;
    const srcY = coords.y * SPRITE_SIZE;

    ctx.save();

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.spriteSheet,
      srcX,
      srcY,
      SPRITE_SIZE,
      SPRITE_SIZE,
      0,
      0,
      ICON_SIZE,
      ICON_SIZE,
    );

    ctx.restore();
  }

  private showTooltip(slotEl: HTMLElement, index: number): void {
    // Tooltip content is populated in render, so we need player data
    // We store the last rendered player for this
    if (!this._lastPlayer) return;
    const slot = this._lastPlayer.inventorySlots[index];
    if (!slot?.type) return;

    const rarity = isRankedItem(slot.type)
      ? (slot.rarity ?? "common")
      : undefined;
    const label = getSlotLabel(slot.type, rarity);
    const actions = getSlotActions(slot.type, rarity);
    const count = getSlotDisplayCount(this._lastPlayer, index);

    this.tooltipEl.innerHTML = renderInventoryTooltipHtml(
      label,
      count,
      slot.type,
      actions,
      this._lastPlayer.ctdmEnabled,
    );
    this.tooltipEl.style.display = "";

    const rect = slotEl.getBoundingClientRect();
    const tipW = 180;
    let left = rect.left + rect.width / 2 - tipW / 2;
    left = Math.max(4, Math.min(window.innerWidth - tipW - 4, left));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.width = `${tipW}px`;
    const below = rect.bottom + 6;
    const height = this.tooltipEl.offsetHeight;
    const top =
      below + height <= window.innerHeight ? below : rect.top - height - 6;
    this.tooltipEl.style.top = `${top}px`;

    // A finger never leaves a slot the way a mouse does.
    clearTimeout(this.tooltipTimer);
    if (isTouchDevice())
      this.tooltipTimer = setTimeout(() => this.hideTooltip(), TOUCH_TIP_MS);
  }

  private tooltipTimer?: ReturnType<typeof setTimeout>;

  private hideTooltip(): void {
    clearTimeout(this.tooltipTimer);
    this.tooltipEl.style.display = "none";
  }

  private _lastPlayer: Player | null = null;

  public update(player: Player): void {
    this._lastPlayer = player;
    this.render(player);
  }

  public setVisible(visible: boolean): void {
    if (!visible) this.drag.cancel();
    this.container.style.display = visible ? "" : "none";
  }

  public dispose(): void {
    this.drag.cancel();
    this.container.remove();
    this.tooltipEl.remove();
  }
}
