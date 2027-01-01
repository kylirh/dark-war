import {
  createInventoryTrash,
  DraggedItem,
  InventoryDiscard,
  InventoryDrag,
} from "./inventory-drag";
import { slotBindingLabel } from "./preferences";
import { captureFocusOpener, restoreFocus } from "./focus-restore";
import { isTouchDevice } from "./touch-device";
import {
  EquipmentSlot,
  INVENTORY_BAR_SIZE,
  INVENTORY_TOTAL_SLOTS,
  ItemType,
  Player,
} from "../../engine/types";
import {
  SPRITE_COORDS,
  SPRITE_SIZE,
  spriteFrame,
  itemSpriteKey,
  wornEquipmentLayers,
} from "../../engine/config/sprites";
import {
  getSlotActions,
  getSlotDisplayCount,
  getSlotLabel,
} from "../../engine/utils/inventory";
import {
  gearIn,
  gearSlot,
  isRankedItem,
  rarityName,
} from "../../engine/utils/equipment";
import {
  playerArmor,
  playerBlastProtection,
  playerSpeed,
} from "../../engine/utils/player-stats";
import {
  DEFAULT_KEY_BINDINGS,
  KEY_BINDING_DEFINITIONS,
  KeyBindingAction,
  quantizeVolumePercent,
  UserPreferences,
  keyCodeToLabel,
  bindingFromEvent,
  matchesBinding,
} from "./preferences";
import { Music } from "./music";
import { Sound } from "./sound";
import { renderInventoryTooltipHtml } from "./inventory-bar";
import { setStatusText } from "./live-region";

export type ModalTab = "inventory" | "settings" | "game";

type SettingsView = "main" | "keybindings";
type GameView = "main" | "host";

export interface CharacterModalOptions {
  preferences: UserPreferences;
  onPreferencesChange: (prefs: UserPreferences) => void;
  canShare?: () => boolean;
  onShare?: (name: string, playerName: string) => Promise<void>;
}

export class CharacterModal {
  private scrim: HTMLElement;
  private window: HTMLElement;
  private tabButtons: Map<ModalTab, HTMLElement> = new Map();
  private tabPanels: Map<ModalTab, HTMLElement> = new Map();
  private invSlotEls: HTMLElement[] = [];
  private readonly inventoryStats = document.createElement("p");
  private readonly portrait = document.createElement("canvas");
  private readonly equipmentButtons = new Map<
    EquipmentSlot,
    HTMLButtonElement
  >();
  private spriteSheet: HTMLImageElement | null = null;
  private _player: Player | null = null;
  private _isOpen = false;
  private _currentTab: ModalTab = "inventory";
  private openerFocus: HTMLElement | null = null;

  // Drag state
  private isDragging = false;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private readonly onDragMove = (e: MouseEvent) => this.handleDragMove(e);
  private readonly onDragEnd = () => this.stopDrag();

  // Inventory drag/grab
  private readonly inventoryDrag = new InventoryDrag((item, target) =>
    this.finishInventoryDrag(item, target),
  );

  private tooltipEl: HTMLElement;

  // Settings sub-view
  private settingsView: SettingsView = "main";
  private settingsViewEls: Map<SettingsView, HTMLElement> = new Map();

  // Game sub-view
  private gameView: GameView = "main";
  private gameViewEls: Map<GameView, HTMLElement> = new Map();
  private shareButton?: HTMLButtonElement;
  private sharing = false;

  // Preferences / settings
  private preferences: UserPreferences;
  private readonly _onPreferencesChange: (prefs: UserPreferences) => void;
  private readonly _opts: CharacterModalOptions;
  private listeningForKey: KeyBindingAction | null = null;

  // Settings DOM refs
  private _sfxSlider: HTMLInputElement | null = null;
  private _sfxLabel: HTMLElement | null = null;
  private _musicSlider: HTMLInputElement | null = null;
  private _musicLabel: HTMLElement | null = null;

  public onClose: (() => void) | null = null;
  public onEquipmentChange:
    | ((slot: EquipmentSlot, inventoryIndex: number | null) => void)
    | null = null;
  public onInventoryDiscard: InventoryDiscard | null = null;
  public onInventorySwap: ((from: number, to: number) => void) | null = null;
  public onNewGame: (() => void) | null = null;
  public onResetTaurus: (() => void) | null = null;
  public onSave: (() => void) | null = null;
  public onLoad: (() => void) | null = null;
  public onQuit: (() => void) | null = null;

  constructor(options: CharacterModalOptions) {
    this._opts = options;
    this.preferences = {
      ...options.preferences,
      keyBindings: { ...options.preferences.keyBindings },
    };
    this._onPreferencesChange = options.onPreferencesChange;

    // Scrim (full-screen background)
    this.scrim = document.createElement("div");
    this.scrim.className = "char-modal-scrim";
    this.scrim.style.display = "none";
    this.scrim.addEventListener("click", () => this.close());
    document.body.appendChild(this.scrim);

    // Tooltip
    this.tooltipEl = this.buildTooltip();
    document.body.appendChild(this.tooltipEl);

    // Window (position: fixed, centered by JS)
    this.window = document.createElement("div");
    this.window.className = "imb-dialog char-modal-window";
    this.window.style.display = "none";
    this.window.setAttribute("role", "dialog");
    this.window.setAttribute("aria-modal", "true");
    this.window.setAttribute("aria-label", "Character Menu");

    this.window.appendChild(this.buildTitlebar());
    this.window.appendChild(this.buildTabBar());
    this.window.appendChild(this.buildTabPanels());

    document.body.appendChild(this.window);

    document.addEventListener("keydown", this.onKeyDown);

    this.loadSpriteSheet();
  }

  // ── DOM builders ─────────────────────────────────────────────────────────────

  private buildTooltip(): HTMLElement {
    const tip = document.createElement("div");
    tip.id = "char-modal-tooltip";
    tip.className = "inv-tooltip char-modal-tooltip";
    tip.style.display = "none";
    return tip;
  }

  private buildTitlebar(): HTMLElement {
    const bar = document.createElement("div");
    bar.className = "imb-dialog-titlebar char-modal-titlebar-drag";

    const closeBtn = document.createElement("button");
    closeBtn.className =
      "imb-dialog-close retro-window-button retro-window-button-close";
    closeBtn.type = "button";
    closeBtn.title = "Close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.innerHTML = '<span aria-hidden="true">✕</span>';
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.close();
    });

    const stripes1 = document.createElement("div");
    stripes1.className = "imb-dialog-stripes";

    const title = document.createElement("span");
    title.className = "imb-dialog-title";
    title.textContent = "Character";

    const stripes2 = document.createElement("div");
    stripes2.className = "imb-dialog-stripes";

    bar.appendChild(closeBtn);
    bar.appendChild(stripes1);
    bar.appendChild(title);
    bar.appendChild(stripes2);

    bar.addEventListener("mousedown", (e) => this.startDrag(e));
    return bar;
  }

  private buildTabBar(): HTMLElement {
    const tabBar = document.createElement("div");
    tabBar.className = "char-modal-tabs";
    tabBar.setAttribute("role", "tablist");

    const tabs: { id: ModalTab; label: string }[] = [
      { id: "inventory", label: "Inventory" },
      { id: "settings", label: "Settings" },
      { id: "game", label: "Game" },
    ];

    for (const tab of tabs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "char-modal-tab-btn";
      btn.setAttribute("role", "tab");
      btn.setAttribute("id", `char-tab-${tab.id}`);
      btn.setAttribute("aria-controls", `char-panel-${tab.id}`);
      btn.textContent = tab.label;
      btn.dataset.tab = tab.id;
      btn.addEventListener("click", () => this.switchTab(tab.id));
      this.tabButtons.set(tab.id, btn);
      tabBar.appendChild(btn);
    }

    return tabBar;
  }

  private buildTabPanels(): HTMLElement {
    const panels = document.createElement("div");
    panels.className = "char-modal-panels";

    const invPanel = this.buildInventoryPanel();
    invPanel.className = "char-modal-panel char-inv-panel";
    invPanel.dataset.panel = "inventory";
    invPanel.setAttribute("role", "tabpanel");
    invPanel.setAttribute("id", "char-panel-inventory");
    invPanel.setAttribute("aria-labelledby", "char-tab-inventory");
    this.tabPanels.set("inventory", invPanel);
    panels.appendChild(invPanel);

    const settingsPanel = this.buildSettingsPanel();
    settingsPanel.className = "char-modal-panel char-settings-panel";
    settingsPanel.dataset.panel = "settings";
    settingsPanel.setAttribute("role", "tabpanel");
    settingsPanel.setAttribute("id", "char-panel-settings");
    settingsPanel.setAttribute("aria-labelledby", "char-tab-settings");
    this.tabPanels.set("settings", settingsPanel);
    panels.appendChild(settingsPanel);

    const gamePanel = this.buildGamePanel();
    gamePanel.className = "char-modal-panel char-game-panel-wrap";
    gamePanel.dataset.panel = "game";
    gamePanel.setAttribute("role", "tabpanel");
    gamePanel.setAttribute("id", "char-panel-game");
    gamePanel.setAttribute("aria-labelledby", "char-tab-game");
    this.tabPanels.set("game", gamePanel);
    panels.appendChild(gamePanel);

    return panels;
  }

  // ── Inventory panel ──────────────────────────────────────────────────────────

  private buildInventoryPanel(): HTMLElement {
    const panel = document.createElement("div");

    const grid = document.createElement("div");
    grid.className = "char-modal-inv-grid";

    for (let i = 0; i < INVENTORY_TOTAL_SLOTS; i++) {
      const slot = this.buildInvSlot(i);
      this.invSlotEls.push(slot);
      grid.appendChild(slot);
    }

    const gearPanel = document.createElement("div");
    gearPanel.className = "char-equipment";
    this.portrait.width = 54;
    this.portrait.height = 56;
    this.portrait.className = "char-player-portrait";
    this.portrait.setAttribute("role", "img");
    this.portrait.setAttribute("aria-label", "Character preview");

    const slots = document.createElement("div");
    slots.className = "char-equipment-slots";
    for (const type of ["helmet", "armor"] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "char-equipment-slot";
      button.dataset.equipmentSlot = type;
      const icon = document.createElement("canvas");
      icon.width = icon.height = SPRITE_SIZE;
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      button.append(icon, label);
      button.addEventListener("click", () => {
        if (this._player?.equipment?.[type])
          this.onEquipmentChange?.(type, null);
      });
      this.equipmentButtons.set(type, button);
      slots.append(button);
    }
    this.inventoryStats.className = "char-inv-stats";
    const details = document.createElement("div");
    const hint = document.createElement("p");
    hint.className = "char-equipment-hint";
    hint.textContent = isTouchDevice()
      ? "Drag gear to a slot to wear it. Tap worn gear to stow it."
      : "Drag gear to a slot or double-click it. Click worn gear to stow it.";
    details.append(this.inventoryStats, hint);
    gearPanel.append(this.portrait, slots, details);
    const footer = document.createElement("div");
    footer.className = "char-inventory-footer";
    footer.append(createInventoryTrash("Trash"));
    panel.append(gearPanel, grid, footer);
    return panel;
  }

  private buildInvSlot(index: number): HTMLElement {
    const slot = document.createElement("div");
    slot.className = "char-inv-slot";
    if (index < INVENTORY_BAR_SIZE) slot.classList.add("bar-slot");
    slot.dataset.inventoryIndex = String(index);
    slot.dataset.index = String(index);

    const keyLabel = document.createElement("span");
    keyLabel.className = "char-inv-key";
    keyLabel.textContent =
      index < INVENTORY_BAR_SIZE ? slotBindingLabel(index) : "";

    const icon = document.createElement("canvas");
    icon.className = "char-inv-icon";
    icon.width = 32;
    icon.height = 32;

    const count = document.createElement("span");
    count.className = "char-inv-count";

    const bar = document.createElement("div");
    bar.className = "char-inv-bar";
    const fill = document.createElement("div");
    fill.className = "char-inv-bar-fill";
    bar.appendChild(fill);

    slot.appendChild(keyLabel);
    slot.appendChild(icon);
    slot.appendChild(count);
    slot.appendChild(bar);

    slot.addEventListener("pointerdown", (e) => {
      const item = this._player?.inventorySlots[index];
      if (item?.type)
        this.inventoryDrag.begin(
          e,
          {
            index,
            type: item.type,
            rarity: item.rarity ?? "common",
          },
          icon,
        );
    });
    slot.addEventListener("mouseenter", (e) =>
      this.showSlotTooltip(slot, index, e),
    );
    slot.addEventListener("mouseleave", () => this.hideSlotTooltip());
    const equip = (): void => {
      const gear = gearIn(this._player?.inventorySlots[index]);
      if (gear) this.onEquipmentChange?.(gearSlot(gear.type), index);
    };
    slot.addEventListener("dblclick", equip);
    slot.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
        event.preventDefault();
        equip();
      }
    });

    return slot;
  }

  // ── Settings panel ───────────────────────────────────────────────────────────

  private buildSettingsPanel(): HTMLElement {
    const panel = document.createElement("div");

    // Main settings view
    const mainView = document.createElement("div");
    mainView.className = "char-settings-view";

    // ── Sound ──────────────────────────────────────────────────────────────────
    mainView.appendChild(this.buildSectionHeading("Sound"));
    const soundStack = document.createElement("div");
    soundStack.className = "imb-settings-stack";

    const sfxRow = document.createElement("div");
    sfxRow.className = "imb-slider-row";
    const sfxLabel = document.createElement("label");
    sfxLabel.htmlFor = "char-sfx-volume";
    sfxLabel.textContent = "Sound Effects";
    this._sfxSlider = document.createElement("input");
    this._sfxSlider.type = "range";
    this._sfxSlider.id = "char-sfx-volume";
    this._sfxSlider.min = "0";
    this._sfxSlider.max = "100";
    this._sfxSlider.step = "5";
    this._sfxSlider.addEventListener("input", () => {
      const percent = quantizeVolumePercent(
        Number.parseInt(this._sfxSlider!.value, 10),
      );
      this._sfxSlider!.value = String(percent);
      const vol = percent / 100;
      Sound.setVolume(vol);
      this.updatePreferences({ sfxVolume: vol });
      this.syncSoundLabels();
    });
    this._sfxLabel = document.createElement("span");
    this._sfxLabel.className = "imb-slider-val";
    sfxRow.appendChild(sfxLabel);
    sfxRow.appendChild(this._sfxSlider);
    sfxRow.appendChild(this._sfxLabel);

    const musicRow = document.createElement("div");
    musicRow.className = "imb-slider-row";
    const musicLabel = document.createElement("label");
    musicLabel.htmlFor = "char-music-volume";
    musicLabel.textContent = "Music";
    this._musicSlider = document.createElement("input");
    this._musicSlider.type = "range";
    this._musicSlider.id = "char-music-volume";
    this._musicSlider.min = "0";
    this._musicSlider.max = "100";
    this._musicSlider.step = "5";
    this._musicSlider.addEventListener("input", () => {
      const percent = quantizeVolumePercent(
        Number.parseInt(this._musicSlider!.value, 10),
      );
      this._musicSlider!.value = String(percent);
      const vol = percent / 100;
      Music.setVolume(vol);
      this.updatePreferences({ musicVolume: vol });
      this.syncSoundLabels();
    });
    this._musicLabel = document.createElement("span");
    this._musicLabel.className = "imb-slider-val";
    musicRow.appendChild(musicLabel);
    musicRow.appendChild(this._musicSlider);
    musicRow.appendChild(this._musicLabel);

    soundStack.appendChild(sfxRow);
    soundStack.appendChild(musicRow);
    mainView.appendChild(soundStack);

    // ── Appearance ─────────────────────────────────────────────────────────────
    mainView.appendChild(this.buildSectionHeading("Appearance"));
    const appearStack = document.createElement("div");
    appearStack.className = "imb-settings-stack";

    const themeRow = document.createElement("div");
    themeRow.className = "imb-theme-row";
    const themeLabel = document.createElement("span");
    themeLabel.className = "imb-theme-label";
    themeLabel.textContent = "Theme";
    const themeToggle = document.createElement("div");
    themeToggle.className = "imb-theme-toggle";
    themeToggle.setAttribute("role", "group");
    themeToggle.setAttribute("aria-label", "Appearance mode");
    for (const [value, text] of [
      ["dark", "Dark"],
      ["light", "Light"],
    ] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "imb-theme-option";
      btn.dataset.themeValue = value;
      btn.textContent = text;
      btn.addEventListener("click", () => {
        this.updatePreferences({ theme: value });
        document.documentElement.dataset.theme = value;
        this.syncAppearanceControls();
      });
      themeToggle.appendChild(btn);
    }
    themeRow.appendChild(themeLabel);
    themeRow.appendChild(themeToggle);

    const zoomRow = document.createElement("div");
    zoomRow.className = "imb-theme-row";
    const zoomLabel = document.createElement("span");
    zoomLabel.className = "imb-theme-label";
    zoomLabel.textContent = "Zoom";
    const zoomToggle = document.createElement("div");
    zoomToggle.className = "imb-theme-toggle";
    zoomToggle.setAttribute("role", "group");
    zoomToggle.setAttribute("aria-label", "Zoom level");
    for (const v of [1, 2, 3] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "imb-theme-option";
      btn.dataset.zoomValue = String(v);
      btn.textContent = `${v}X`;
      btn.addEventListener("click", () => {
        this.updatePreferences({ zoom: v });
        this.syncAppearanceControls();
      });
      zoomToggle.appendChild(btn);
    }
    zoomRow.appendChild(zoomLabel);
    zoomRow.appendChild(zoomToggle);

    appearStack.appendChild(themeRow);
    appearStack.appendChild(zoomRow);
    mainView.appendChild(appearStack);

    // ── Keybindings button ─────────────────────────────────────────────────────
    mainView.appendChild(this.buildSectionHeading("Controls"));
    const kbBtn = document.createElement("button");
    kbBtn.type = "button";
    kbBtn.className = "char-nav-btn";
    kbBtn.textContent = "Keyboard Bindings →";
    kbBtn.addEventListener("click", () => this.setSettingsView("keybindings"));
    mainView.appendChild(kbBtn);

    this.settingsViewEls.set("main", mainView);
    panel.appendChild(mainView);

    // ── Keybindings sub-view ───────────────────────────────────────────────────
    const kbView = document.createElement("div");
    kbView.className = "char-settings-view";
    kbView.style.display = "none";

    const kbHeader = document.createElement("div");
    kbHeader.className = "char-sub-header";
    const kbBackBtn = document.createElement("button");
    kbBackBtn.type = "button";
    kbBackBtn.className = "imb-btn imb-back-btn";
    kbBackBtn.textContent = "← Back";
    kbBackBtn.addEventListener("click", () => this.setSettingsView("main"));
    const kbTitle = document.createElement("h3");
    kbTitle.className = "char-sub-title";
    kbTitle.textContent = "Keyboard Bindings";
    kbHeader.appendChild(kbBackBtn);
    kbHeader.appendChild(kbTitle);
    kbView.appendChild(kbHeader);

    const kbList = document.createElement("div");
    kbList.className = "imb-keybinding-list char-keybinding-list";
    for (const def of KEY_BINDING_DEFINITIONS) {
      const row = document.createElement("div");
      row.className = "imb-keybinding-row";
      row.dataset.keybindingRow = def.action;
      const actionLabel = document.createElement("span");
      actionLabel.textContent = def.label;
      const keyBtn = document.createElement("button");
      keyBtn.type = "button";
      keyBtn.className = "imb-keybinding-button";
      keyBtn.dataset.keybindingAction = def.action;
      keyBtn.addEventListener("click", () => {
        this.listeningForKey =
          this.listeningForKey === def.action ? null : def.action;
        this.syncKeybindingControls();
      });
      row.appendChild(actionLabel);
      row.appendChild(keyBtn);
      kbList.appendChild(row);
    }
    kbView.appendChild(kbList);

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "imb-btn";
    resetBtn.style.marginTop = "12px";
    resetBtn.textContent = "Restore Defaults";
    resetBtn.addEventListener("click", () => {
      this.updatePreferences({ keyBindings: { ...DEFAULT_KEY_BINDINGS } });
      this.syncKeybindingControls();
    });
    kbView.appendChild(resetBtn);

    this.settingsViewEls.set("keybindings", kbView);
    panel.appendChild(kbView);

    return panel;
  }

  private buildSectionHeading(text: string): HTMLElement {
    const h = document.createElement("h4");
    h.className = "char-settings-heading";
    h.textContent = text;
    return h;
  }

  // ── Game panel ───────────────────────────────────────────────────────────────

  private buildGamePanel(): HTMLElement {
    const wrap = document.createElement("div");

    // ── Main game view ─────────────────────────────────────────────────────────
    const mainView = document.createElement("div");
    mainView.className = "char-game-view";

    const logo = document.createElement("img");
    logo.src = "assets/img/logo.webp";
    logo.alt = "Dark War";
    logo.className = "char-game-logo";
    mainView.appendChild(logo);

    const btnGroup = document.createElement("div");
    btnGroup.className = "char-game-buttons";

    const makeBtn = (label: string, handler: () => void): HTMLButtonElement => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "char-modal-game-btn";
      btn.textContent = label;
      btn.addEventListener("click", handler);
      return btn;
    };

    btnGroup.appendChild(makeBtn("Resume Game", () => this.close()));
    btnGroup.appendChild(
      makeBtn("Reset stuck Taurus", () => {
        this.close();
        this.onResetTaurus?.();
      }),
    );
    btnGroup.appendChild(makeBtn("Save Game", () => this.onSave?.()));
    btnGroup.appendChild(makeBtn("Load Game", () => this.onLoad?.()));
    btnGroup.appendChild(
      makeBtn("New Game", () => {
        this.close();
        this.onNewGame?.();
      }),
    );
    if (this._opts.onShare) {
      this.shareButton = makeBtn("Open to LAN", () => this.setGameView("host"));
      btnGroup.appendChild(this.shareButton);
    }
    btnGroup.appendChild(makeBtn("Quit", () => this.onQuit?.()));

    mainView.appendChild(btnGroup);
    this.gameViewEls.set("main", mainView);
    wrap.appendChild(mainView);

    if (!this._opts.onShare) return wrap;
    // ── Host view ──────────────────────────────────────────────────────────────
    const hostView = document.createElement("div");
    hostView.className = "char-game-view";
    hostView.style.display = "none";
    hostView.appendChild(
      this.buildGameSubHeader("Open to LAN", () => this.setGameView("main")),
    );
    const hostForm = this.buildInputStack([
      {
        id: "char-mp-game-name",
        label: "Game Name",
        placeholder: "Dark War",
        maxlength: 32,
      },
      {
        id: "char-mp-host-name",
        label: "Your Name",
        placeholder: "Player",
        maxlength: 24,
      },
    ]);
    const hint = document.createElement("p");
    hint.className = "char-mp-hint";
    hint.textContent =
      "Anyone on your LAN can join this world. Progress saves separately under the game name. Choose Resume Shared World by Name from the main menu to return.";
    hostForm.prepend(hint);
    const hostStatus = document.createElement("div");
    hostStatus.id = "char-mp-host-status";
    hostStatus.className = "char-mp-status hidden";
    hostStatus.setAttribute("role", "status");
    hostStatus.setAttribute("aria-live", "polite");
    const hostBtn = document.createElement("button");
    hostBtn.type = "button";
    hostBtn.className = "char-modal-game-btn";
    hostBtn.textContent = "Start Hosting";
    hostBtn.addEventListener("click", async () => {
      if (this.sharing || !this._opts.canShare?.()) return;
      const field = (id: string): string =>
        hostForm.querySelector<HTMLInputElement>("#" + id)!.value.trim();
      const name = field("char-mp-game-name");
      if (!name) {
        setStatusText(hostStatus, "Choose a name for the shared world.");
        return;
      }
      this.sharing = true;
      hostForm.inert = true;
      setStatusText(hostStatus, "Opening world…");
      try {
        await this._opts.onShare!(name, field("char-mp-host-name") || "Player");
        this.sharing = false;
        this.setGameView("main");
        this.close();
      } catch (error) {
        setStatusText(
          hostStatus,
          error instanceof Error ? error.message : "Could not start hosting.",
        );
      } finally {
        hostForm.inert = false;
        this.sharing = false;
        if (this._isOpen) hostBtn.focus();
      }
    });
    hostForm.appendChild(hostStatus);
    hostForm.appendChild(hostBtn);
    hostView.appendChild(hostForm);
    this.gameViewEls.set("host", hostView);
    wrap.appendChild(hostView);

    return wrap;
  }

  private buildGameSubHeader(title: string, onBack: () => void): HTMLElement {
    const header = document.createElement("div");
    header.className = "char-sub-header";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "imb-btn imb-back-btn";
    backBtn.textContent = "← Back";
    backBtn.addEventListener("click", onBack);
    const titleEl = document.createElement("h3");
    titleEl.className = "char-sub-title";
    titleEl.textContent = title;
    header.appendChild(backBtn);
    header.appendChild(titleEl);
    return header;
  }

  private buildInputStack(
    fields: {
      id: string;
      label: string;
      placeholder: string;
      maxlength: number;
    }[],
  ): HTMLElement {
    const stack = document.createElement("div");
    stack.className = "char-mp-form";
    for (const f of fields) {
      const row = document.createElement("div");
      row.className = "imb-input-row";
      const label = document.createElement("label");
      label.htmlFor = f.id;
      label.textContent = f.label;
      const input = document.createElement("input");
      input.className = "imb-text-input";
      input.id = f.id;
      input.type = "text";
      input.maxLength = f.maxlength;
      input.placeholder = f.placeholder;
      row.appendChild(label);
      row.appendChild(input);
      stack.appendChild(row);
    }
    return stack;
  }

  // ── Drag ─────────────────────────────────────────────────────────────────────

  private startDrag(e: MouseEvent): void {
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = this.window.getBoundingClientRect();
    this.dragOffsetX = e.clientX - rect.left;
    this.dragOffsetY = e.clientY - rect.top;
    this.isDragging = true;
    this.window.classList.add("dragging");
    document.addEventListener("mousemove", this.onDragMove);
    document.addEventListener("mouseup", this.onDragEnd);
    e.preventDefault();
  }

  private handleDragMove(e: MouseEvent): void {
    if (!this.isDragging) return;
    const maxLeft = Math.max(
      8,
      window.innerWidth - this.window.offsetWidth - 8,
    );
    const maxTop = Math.max(
      8,
      window.innerHeight - this.window.offsetHeight - 8,
    );
    this.window.style.left = `${Math.min(Math.max(8, e.clientX - this.dragOffsetX), maxLeft)}px`;
    this.window.style.top = `${Math.min(Math.max(8, e.clientY - this.dragOffsetY), maxTop)}px`;
    this.window.style.transform = "none";
  }

  private stopDrag(): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.window.classList.remove("dragging");
    document.removeEventListener("mousemove", this.onDragMove);
    document.removeEventListener("mouseup", this.onDragEnd);
  }

  private centerWindow(): void {
    this.window.style.transform = "";
    this.window.style.left = "";
    this.window.style.top = "";
  }

  // ── Settings ───────────────────────────────────────────────────────

  private setSettingsView(view: SettingsView): void {
    this.settingsView = view;
    for (const [id, el] of this.settingsViewEls) {
      el.style.display = id === view ? "" : "none";
    }
    if (view === "main") this.syncSettingsControls();
    if (view === "keybindings") this.syncKeybindingControls();
  }

  private setGameView(view: GameView): void {
    if (this.sharing) return;
    this.gameView = view;
    for (const [id, el] of this.gameViewEls) {
      el.style.display = id === view ? "" : "none";
    }
    if (view === "host")
      this.window
        .querySelector<HTMLInputElement>("#char-mp-game-name")
        ?.focus();
  }

  // ── Sprite sheet ─────────────────────────────────────────────────────────────

  private loadSpriteSheet(): void {
    const img = new Image();
    img.src = "assets/img/sprites.png";
    img.onload = () => {
      this.spriteSheet = img;
      if (this._player && this._isOpen) this.renderInventory(this._player);
    };
  }

  // ── Event handlers ───────────────────────────────────────────────────────────

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this._isOpen) return;
    if (this.sharing) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Keybinding capture
    if (this.listeningForKey) {
      e.preventDefault();
      e.stopPropagation();
      const binding = bindingFromEvent(e);
      if (!binding) return;
      this.assignKeyBinding(this.listeningForKey, binding);
      this.listeningForKey = null;
      this.syncKeybindingControls();
      return;
    }

    // Escape navigation
    if (matchesBinding(e, "gameMenu", this.preferences)) {
      e.preventDefault();
      if (this.inventoryDrag.active) {
        this.inventoryDrag.cancel();
        return;
      }
      if (
        this._currentTab === "settings" &&
        this.settingsView === "keybindings"
      ) {
        this.setSettingsView("main");
        return;
      }
      if (this._currentTab === "game" && this.gameView !== "main") {
        this.setGameView("main");
        return;
      }
      this.close();
      return;
    }

    if (
      e.target instanceof HTMLElement &&
      (e.target.matches("input, textarea, select") ||
        e.target.isContentEditable)
    )
      return;
    for (const [action, callback] of [
      ["save", this.onSave],
      ["load", this.onLoad],
      ["newGame", this.onNewGame],
    ] as const) {
      if (matchesBinding(e, action, this.preferences)) {
        e.preventDefault();
        if (!e.repeat) callback?.();
        return;
      }
    }

    // Tab switching
    if (matchesBinding(e, "inventoryTab", this.preferences)) {
      e.preventDefault();
      this.switchTab("inventory");
      return;
    }
    if (matchesBinding(e, "settingsTab", this.preferences)) {
      e.preventDefault();
      this.switchTab("settings");
      return;
    }
    if (matchesBinding(e, "gameTab", this.preferences)) {
      e.preventDefault();
      this.switchTab("game");
      return;
    }
  };

  private finishInventoryDrag(item: DraggedItem, target: Element | null): void {
    const current = this._player?.inventorySlots[item.index];
    if (
      current?.type !== item.type ||
      (current.rarity ?? "common") !== item.rarity
    )
      return;
    const equipmentSlot = target?.closest<HTMLElement>("[data-equipment-slot]")
      ?.dataset.equipmentSlot;
    if (equipmentSlot === "armor" || equipmentSlot === "helmet") {
      this.onEquipmentChange?.(equipmentSlot, item.index);
      return;
    }
    const slot = target?.closest<HTMLElement>("[data-inventory-index]");
    if (slot) {
      this.onInventorySwap?.(item.index, Number(slot.dataset.inventoryIndex));
    } else if (target?.closest("[data-inventory-trash]")) {
      this.onInventoryDiscard?.(item, "trash");
    } else if (
      !target ||
      !this.window.contains(target) ||
      (this.tabPanels.get("inventory")?.contains(target) &&
        !target.closest("button"))
    ) {
      this.onInventoryDiscard?.(item, "ground");
    }
  }

  private showSlotTooltip(
    slotEl: HTMLElement,
    index: number,
    _e: MouseEvent,
  ): void {
    if (!this._player) return;
    const slot = this._player.inventorySlots[index];
    if (!slot?.type) return;
    const rarity = isRankedItem(slot.type)
      ? (slot.rarity ?? "common")
      : undefined;
    const label = getSlotLabel(slot.type, rarity);
    const actions = getSlotActions(slot.type, rarity);
    const count = getSlotDisplayCount(this._player, index);
    this.tooltipEl.innerHTML = renderInventoryTooltipHtml(
      label,
      count,
      slot.type,
      actions,
      this._player.ctdmEnabled,
    );
    this.tooltipEl.style.display = "";
    const rect = slotEl.getBoundingClientRect();
    const tipW = 180;
    let left = rect.right + 8;
    if (left + tipW > window.innerWidth - 4) left = rect.left - tipW - 8;
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${Math.min(rect.top, window.innerHeight - 120)}px`;
    this.tooltipEl.style.width = `${tipW}px`;
  }

  private hideSlotTooltip(): void {
    this.tooltipEl.style.display = "none";
  }

  // ── Settings sync ────────────────────────────────────────────────────────────

  private syncSettingsControls(): void {
    this.syncSoundLabels();
    this.syncAppearanceControls();
  }

  private syncSoundLabels(): void {
    const sfxVolume = quantizeVolumePercent(this.preferences.sfxVolume * 100);
    const musicVolume = quantizeVolumePercent(
      this.preferences.musicVolume * 100,
    );
    if (this._sfxSlider) this._sfxSlider.value = String(sfxVolume);
    if (this._sfxLabel) this._sfxLabel.textContent = `${sfxVolume}%`;
    if (this._musicSlider) this._musicSlider.value = String(musicVolume);
    if (this._musicLabel) this._musicLabel.textContent = `${musicVolume}%`;
  }

  private syncAppearanceControls(): void {
    this.window
      .querySelectorAll<HTMLElement>("[data-theme-value]")
      .forEach((btn) => {
        const isSelected = btn.dataset.themeValue === this.preferences.theme;
        btn.classList.toggle("selected", isSelected);
        btn.setAttribute("aria-pressed", String(isSelected));
      });
    this.window
      .querySelectorAll<HTMLElement>("[data-zoom-value]")
      .forEach((btn) => {
        const isSelected =
          Number.parseInt(btn.dataset.zoomValue ?? "1") ===
          this.preferences.zoom;
        btn.classList.toggle("selected", isSelected);
        btn.setAttribute("aria-pressed", String(isSelected));
      });
  }

  private syncKeybindingControls(): void {
    this.window
      .querySelectorAll<HTMLButtonElement>("[data-keybinding-action]")
      .forEach((btn) => {
        const action = btn.dataset.keybindingAction as
          | KeyBindingAction
          | undefined;
        if (!action) return;
        btn.textContent =
          this.listeningForKey === action
            ? "Press a key (click to cancel)"
            : keyCodeToLabel(this.preferences.keyBindings[action] ?? "");
        btn.classList.toggle("listening", this.listeningForKey === action);
      });
  }

  // ── Preferences management ───────────────────────────────────────────────────

  private updatePreferences(next: Partial<UserPreferences>): void {
    this.preferences = {
      ...this.preferences,
      ...next,
      keyBindings: next.keyBindings
        ? { ...next.keyBindings }
        : { ...this.preferences.keyBindings },
    };
    this._onPreferencesChange({
      ...this.preferences,
      keyBindings: { ...this.preferences.keyBindings },
    });
  }

  private assignKeyBinding(action: KeyBindingAction, code: string): void {
    const keyBindings = { ...this.preferences.keyBindings };
    for (const def of KEY_BINDING_DEFINITIONS) {
      if (def.action !== action && keyBindings[def.action] === code) {
        keyBindings[def.action] = this.preferences.keyBindings[action];
      }
    }
    keyBindings[action] = code;
    this.updatePreferences({ keyBindings });
  }

  public setPreferences(prefs: UserPreferences): void {
    this.preferences = { ...prefs, keyBindings: { ...prefs.keyBindings } };
    this.window
      .querySelectorAll<HTMLElement>(".char-inv-slot")
      .forEach((slot) => {
        const index = Number(slot.dataset.index);
        const label = slot.querySelector<HTMLElement>(".char-inv-key");
        if (label && index < INVENTORY_BAR_SIZE)
          label.textContent = slotBindingLabel(index);
      });
    if (this._isOpen && this._currentTab === "settings")
      this.syncSettingsControls();
    if (
      this._isOpen &&
      this._currentTab === "settings" &&
      this.settingsView === "keybindings"
    )
      this.syncKeybindingControls();
  }

  // ── Tab management ───────────────────────────────────────────────────────────

  public get currentTab(): ModalTab {
    return this._currentTab;
  }

  public switchTab(tab: ModalTab): void {
    if (this.sharing) return;
    this._currentTab = tab;
    this.listeningForKey = null;

    for (const [id, btn] of this.tabButtons) {
      const isActive = id === tab;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    }
    for (const [id, panel] of this.tabPanels)
      panel.style.display = id === tab ? "" : "none";

    if (tab === "settings") {
      this.setSettingsView(this.settingsView);
      this.syncSettingsControls();
    }
    if (tab === "game") {
      if (this.shareButton) this.shareButton.hidden = !this._opts.canShare?.();
      this.setGameView("main");
    }
  }

  // ── Public API ───────────────────────────────────────────────────────────────

  public open(tab: ModalTab = "inventory", player: Player): void {
    if (this._isOpen) {
      if (this._currentTab !== tab) this.switchTab(tab);
      return;
    }
    this.openerFocus = captureFocusOpener();
    this._player = player;
    this._isOpen = true;
    this.scrim.style.display = "";
    this.window.style.display = "";
    this.centerWindow();
    document.body.classList.add("imb-modal-open");
    this.switchTab(tab);
    this.renderInventory(player);
    this.tabButtons.get(tab)?.focus();
  }

  public close(): void {
    if (this.sharing || !this._isOpen) return;
    this.inventoryDrag.cancel();
    this.hideSlotTooltip();
    this.listeningForKey = null;
    this.stopDrag();
    this._isOpen = false;
    // Opening moves focus into the modal, so closing has to hand it back;
    // otherwise focus is stranded on a hidden button. The restore target is the
    // opener, per the focus contract in retro-modal.ts — the game canvas is only
    // the fallback restoreFocus applies when there is no usable opener.
    const ownedFocus = this.window.contains(document.activeElement);
    this.scrim.style.display = "none";
    this.window.style.display = "none";
    document.body.classList.remove("imb-modal-open");
    if (ownedFocus) restoreFocus(this.openerFocus);
    this.onClose?.();
  }

  public isOpen(): boolean {
    return this._isOpen;
  }

  public renderInventory(player: Player): void {
    this._player = player;
    if (!this._isOpen) return;
    const speed = Math.round(playerSpeed(player));
    const blast = Math.round(playerBlastProtection(player) * 100);
    setStatusText(
      this.inventoryStats,
      `Speed ${speed} px/s · Armor ${playerArmor(player)}${blast ? ` · Blast protection ${blast}%` : ""}`,
    );
    this.renderEquipment(player);
    for (let i = 0; i < INVENTORY_TOTAL_SLOTS; i++)
      this.renderInvSlot(player, i);
  }

  private renderEquipment(player: Player): void {
    for (const [type, button] of this.equipmentButtons) {
      const gear = player.equipment?.[type];
      const label = button.querySelector("span")!;
      const icon = button.querySelector("canvas")!;
      const slotName = type === "armor" ? "Armor" : "Helmet";
      const name = gear
        ? `${rarityName(gear.rarity)} ${getSlotLabel(gear.type)}`
        : "Empty";
      setStatusText(label, `${slotName} · ${name}`);
      button.setAttribute(
        "aria-label",
        gear ? `Stow ${name}` : `${slotName} slot empty`,
      );
      button.dataset.rarity = gear?.rarity ?? "";
      button.setAttribute("aria-disabled", String(!gear));
      icon.getContext("2d")?.clearRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      if (gear)
        this.drawSpriteOnCanvas(icon, itemSpriteKey(gear.type, gear.rarity));
    }

    const ctx = this.portrait.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, this.portrait.width, this.portrait.height);
    const center = this.portrait.width / 2;
    const baseline = 49;
    const body = spriteFrame("player");
    this.drawAtlasSprite(
      ctx,
      "player",
      center - body.renderWidth / 2,
      baseline - body.renderHeight,
      body.renderWidth,
      body.renderHeight,
    );
    for (const layer of wornEquipmentLayers(player)) {
      this.drawAtlasSprite(
        ctx,
        layer.key,
        center - layer.width / 2,
        baseline - layer.bottom - layer.height,
        layer.width,
        layer.height,
      );
    }
  }

  private renderInvSlot(player: Player, index: number): void {
    const slotEl = this.invSlotEls[index];
    if (!slotEl) return;
    const slot = player.inventorySlots[index];
    const isSelected =
      index < INVENTORY_BAR_SIZE && player.selectedBarSlot === index;
    slotEl.classList.toggle("selected", isSelected);
    slotEl.classList.toggle("empty", !slot?.type);
    const icon = slotEl.querySelector(".char-inv-icon") as HTMLCanvasElement;
    const ctx = icon.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 32, 32);
    const gear = gearIn(slot);
    slotEl.dataset.rarity = isRankedItem(slot?.type ?? null)
      ? (slot.rarity ?? "common")
      : "";
    if (gear) {
      slotEl.tabIndex = 0;
      slotEl.setAttribute("role", "button");
      slotEl.setAttribute(
        "aria-label",
        `Equip ${rarityName(gear.rarity)} ${getSlotLabel(gear.type)}`,
      );
    } else {
      slotEl.removeAttribute("tabindex");
      slotEl.removeAttribute("role");
      slotEl.removeAttribute("aria-label");
    }
    if (slot?.type)
      this.drawSpriteOnCanvas(icon, itemSpriteKey(slot.type, slot.rarity));
    const countEl = slotEl.querySelector(".char-inv-count") as HTMLElement;
    const count = slot?.type ? getSlotDisplayCount(player, index) : null;
    if (count !== null && count !== undefined) {
      countEl.textContent = String(count);
      countEl.style.display = "";
    } else countEl.style.display = "none";
    const fill = slotEl.querySelector(".char-inv-bar-fill") as HTMLElement;
    if (slot?.type === ItemType.PISTOL) {
      const pct = Math.max(0, Math.min(1, player.ammo / 12));
      fill.style.width = `${pct * 100}%`;
      fill.style.setProperty("--bar-color", "#1d8f8f");
      fill.parentElement!.style.display = "";
    } else if (slot?.type === ItemType.LASER_PISTOL) {
      const pct = Math.max(
        0,
        Math.min(1, player.laserCharge / player.laserChargeMax),
      );
      fill.style.width = `${pct * 100}%`;
      fill.style.setProperty("--bar-color", "#ee5547");
      fill.parentElement!.style.display = "";
    } else {
      fill.parentElement!.style.display = "none";
    }
  }

  private drawSpriteOnCanvas(canvas: HTMLCanvasElement, key: string): void {
    const ctx = canvas.getContext("2d");
    if (ctx) this.drawAtlasSprite(ctx, key, 0, 0, canvas.width, canvas.height);
  }

  private drawAtlasSprite(
    ctx: CanvasRenderingContext2D,
    key: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    if (!this.spriteSheet) return;
    const coords = SPRITE_COORDS[key];
    if (!coords) return;
    const frame = spriteFrame(key);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.spriteSheet,
      coords.x * SPRITE_SIZE,
      coords.y * SPRITE_SIZE,
      frame.width * SPRITE_SIZE,
      frame.height * SPRITE_SIZE,
      Math.round(x),
      Math.round(y),
      width,
      height,
    );
    ctx.restore();
  }

  public dispose(): void {
    this.stopDrag();
    document.removeEventListener("keydown", this.onKeyDown);
    this.window.remove();
    this.scrim.remove();
    this.tooltipEl.remove();
    this.inventoryDrag.cancel();
  }
}
