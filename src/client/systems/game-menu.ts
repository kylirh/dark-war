/**
 * Reusable retro system modal components for game menu dialogs.
 */
import { Music } from "./music";
import { captureFocusOpener, restoreFocus } from "./focus-restore";
import { RetroModal } from "./retro-modal";
import {
  DEFAULT_KEY_BINDINGS,
  KEY_BINDING_DEFINITIONS,
  KeyBindingAction,
  keyBindingContext,
  quantizeVolumePercent,
  UserPreferences,
  keyCodeToLabel,
  bindingFromEvent,
  matchesBinding,
} from "./preferences";
import { Sound } from "./sound";
import { LobbyPlayer } from "../../net/multiplayer-client";
import {
  currentPageProtocol,
  resolveServerAddress,
} from "../../net/server-address";
import { escapeHtml } from "./html-escape";
import { buildFirstPlayHints, FirstPlayHintBindings } from "./first-play-hints";
import {
  SERVER_LIST_ERROR,
  SERVER_LIST_UNRENDERED,
  setStatusText,
} from "./live-region";

// ─── Types ─────────────────────────────────────────────────────────────────────

type ThemeMode = "dark" | "light";
type PauseMenuAction =
  | "continue"
  | "save"
  | "load"
  | "new-game"
  | "multiplayer"
  | "settings"
  | "quit";
type PauseMenuView =
  | "main"
  | "settings"
  | "keybindings"
  | "multiplayer"
  | "host-game"
  | "browse-games"
  | "join-ip"
  | "lobby";

interface PauseMenuItem {
  action: PauseMenuAction;
  label: string;
}

export interface DiscoveredServer {
  ip: string;
  port: number;
  name: string;
  host: string;
  players: number;
  maxPlayers: number;
  phase: "lobby" | "playing";
}

interface GameMenuOptions {
  pausesGame: boolean;
  preferences: UserPreferences;
  allowPauseMenuClose?: boolean;
  allowSaveLoad?: boolean;
  canContinue?: boolean;
  mainMenuPresentation?: boolean;
  onModalStateChange?: (hasOpenModal: boolean) => void;
  onPreferencesChange?: (preferences: UserPreferences) => void;
  onNewGame?: () => void;
  onContinue?: () => void;
  onSave?: () => void;
  onLoad?: () => void;
  onQuit?: () => void;
  // Multiplayer
  onMultiplayerHost?: (
    gameName: string,
    playerName: string,
    resume: boolean,
  ) => void;
  onMultiplayerJoin?: (serverUrl: string, playerName: string) => void;
  onMultiplayerStartGame?: () => void;
  onMultiplayerLeaveLobby?: () => void;
  onMultiplayerGetServers?: () => Promise<DiscoveredServer[]>;
  onMultiplayerStartDiscovery?: () => void;
  onMultiplayerStopDiscovery?: () => void;
}
// ─── GameMenu ────────────────────────────────────────────────────────────────────

export class GameMenu {
  private readonly pauseItems: PauseMenuItem[];
  private readonly options: GameMenuOptions;
  private readonly modals: Map<string, RetroModal> = new Map();
  private readonly scrim: HTMLElement;
  private preferences: UserPreferences;
  private pauseMenuView: PauseMenuView = "main";
  private pauseMenuSelection = 1;
  private pauseMenuMessage: string | null = null;
  private listeningForKey: KeyBindingAction | null = null;
  private canContinue: boolean;
  private shouldFocusPauseMenu = false;
  private aboutDialogOpener: HTMLElement | null = null;
  private pauseMenuOpener: HTMLElement | null = null;

  // Multiplayer state
  private mpPlayerName = "Player";
  private mpGameName = "Dark War";
  private mpLobbyPlayers: LobbyPlayer[] = [];
  private mpIsHost = false;
  private mpConnectionState:
    | "disconnected"
    | "connecting"
    | "lobby"
    | "playing" = "disconnected";
  private mpRefreshTimer: number | null = null;
  private mpLastRenderedServerKey: string = SERVER_LIST_UNRENDERED;
  private mpCachedLocalIps: string[] | null = null;

  private readonly onKeyDown = (event: KeyboardEvent): void =>
    this.handleKeyDown(event);

  constructor(options: GameMenuOptions) {
    this.options = options;
    this.pauseItems = this.buildPauseItems(options.allowSaveLoad ?? false);
    this.canContinue = options.canContinue ?? true;
    this.preferences = {
      ...options.preferences,
      keyBindings: { ...options.preferences.keyBindings },
    };
    this.applyTheme(this.preferences.theme);
    this.scrim = document.createElement("div");
    this.scrim.className = "imb-modal-scrim hidden";
    document.body.appendChild(this.scrim);
    this.injectHTML();
    this.attachListeners();
  }

  private buildPauseItems(allowSaveLoad: boolean): PauseMenuItem[] {
    if (allowSaveLoad) {
      return [
        { action: "continue", label: "Resume Game" },
        { action: "save", label: "Save Game" },
        { action: "load", label: "Load Game" },
        { action: "new-game", label: "New Game" },
        { action: "settings", label: "Settings" },
        { action: "quit", label: "Quit" },
      ];
    }

    return [
      { action: "new-game", label: "New Game" },
      { action: "continue", label: "Load Game" },
      ...(this.options.mainMenuPresentation
        ? [{ action: "multiplayer" as const, label: "Multiplayer" }]
        : []),
      { action: "settings", label: "Settings" },
      { action: "quit", label: "Quit" },
    ];
  }

  // ── HTML injection ──────────────────────────────────────────────────────────────

  private injectHTML(): void {
    const aboutDialog = new RetroModal({
      id: "about-dialog",
      title: "About Dark War",
      initialPosition: { top: 132, left: 156 },
      onOpen: () => {
        this.modals
          .get("about-dialog")
          ?.element.querySelector<HTMLElement>("[data-close='about-dialog']")
          ?.focus();
      },
      onClose: () => {
        this.handleModalClosed();
        restoreFocus(this.aboutDialogOpener);
        this.aboutDialogOpener = null;
      },
      body: `
        <div class="imb-about-layout">
          <img src="assets/img/app-icon.png" class="imb-about-icon" alt="Dark War thunderbolt" />
          <div class="imb-about-text">
            <h2 class="imb-about-title">DARK WAR</h2>
            <p class="imb-about-version">Version 0.1.0 - 2026</p>
            <div class="imb-about-sep"></div>
            <p>A roguelike remake of <em>Mission Thunderbolt</em> (1992).</p>
            <p>Fluid movement, Superhot-style time mechanics, mouse-aimed combat,
            and destructible environments.</p>
            <div class="imb-about-sep"></div>
            <p class="imb-about-credit">Designed &amp; developed by<br>
            <strong>Kyle Horton</strong></p>
            <p class="imb-about-small">Built with TypeScript &amp; Pixi.js.</p>
          </div>
        </div>
        <div class="imb-dialog-footer">
          <button class="imb-btn" data-close="about-dialog" type="button">Close</button>
        </div>
      `,
    });
    this.registerModal(aboutDialog);

    const pauseDialog = new RetroModal({
      id: "pause-dialog",
      title: "Dark War",
      className: `imb-pause-dialog${this.options.mainMenuPresentation ? " imb-main-menu-dialog" : ""}`,
      centerOnOpen: true,
      initialPosition: { top: 96, left: 96 },
      onOpen: () => this.syncPauseMenu(),
      onClose: () => {
        this.handleModalClosed();
        restoreFocus(this.pauseMenuOpener);
        this.pauseMenuOpener = null;
      },
      body: this.buildPauseDialogBody(),
    });
    this.registerModal(pauseDialog);
  }

  private buildPauseDialogBody(): string {
    return `
      <div class="imb-pause-menu">

        <!-- ── Main view ── -->
        <div class="imb-pause-view" data-pause-view="main">
          <img src="assets/img/logo.webp" class="imb-pause-logo" alt="Dark War" />
          <div class="imb-pause-message hidden" id="pause-menu-message"></div>
          <div class="imb-pause-options">
            ${this.pauseItems
              .map(
                (item, index) => `
              <button
                class="imb-pause-option"
                data-pause-action="${item.action}"
                data-pause-index="${index}"
                type="button"
              >${item.label}</button>
            `,
              )
              .join("")}
          </div>
        </div>

        <!-- ── Settings view ── -->
        <div class="imb-pause-view hidden" data-pause-view="settings">
          <div class="imb-settings-header">
            <button class="imb-btn imb-back-btn" data-settings-back type="button">Back</button>
            <h3>Settings</h3>
          </div>
          <div class="imb-settings-stack">
            <div class="imb-slider-row">
              <label for="pause-sfx-volume">Sound Effects</label>
              <input type="range" id="pause-sfx-volume" min="0" max="100" step="5" value="50" />
              <span class="imb-slider-val" id="pause-sfx-vol-label">50%</span>
            </div>
            <div class="imb-slider-row">
              <label for="pause-music-volume">Music</label>
              <input type="range" id="pause-music-volume" min="0" max="100" step="5" value="30" />
              <span class="imb-slider-val" id="pause-music-vol-label">30%</span>
            </div>
            <div class="imb-theme-row">
              <span class="imb-theme-label">Appearance</span>
              <div class="imb-theme-toggle" role="group" aria-label="Appearance mode">
                <button class="imb-theme-option" data-settings-theme-value="dark" type="button">Dark</button>
                <button class="imb-theme-option" data-settings-theme-value="light" type="button">Light</button>
              </div>
            </div>
            <div class="imb-theme-row">
              <span class="imb-theme-label">Zoom</span>
              <div class="imb-theme-toggle" role="group" aria-label="Zoom level">
                <button class="imb-theme-option" data-zoom-value="1" type="button">1X</button>
                <button class="imb-theme-option" data-zoom-value="2" type="button">2X</button>
                <button class="imb-theme-option" data-zoom-value="3" type="button">3X</button>
              </div>
            </div>
            <button class="imb-btn" data-open-keybindings type="button">Keyboard Bindings</button>
          </div>
        </div>

        <!-- ── Keybindings view ── -->
        <div class="imb-pause-view hidden" data-pause-view="keybindings">
          <div class="imb-settings-header">
            <button class="imb-btn imb-back-btn" data-keybindings-back type="button">Back</button>
            <h3>Keyboard Bindings</h3>
          </div>
          <details data-controls-guide>
            <summary class="imb-btn" data-controls-guide-summary>Controls Guide</summary>
            <ol
              class="imb-keybinding-list"
              data-controls-guide-list
              style="margin-top: 8px; padding-left: 20px; font-size: 13px; line-height: 1.35;"
            ></ol>
          </details>
          <div class="imb-keybinding-list">
            ${KEY_BINDING_DEFINITIONS.map(
              (definition) => `
              <div
                class="imb-keybinding-row"
                data-keybinding-row="${definition.action}"
              >
                <span>${definition.label}</span>
                <button
                  class="imb-keybinding-button"
                  data-keybinding-action="${definition.action}"
                  type="button"
                ></button>
              </div>
            `,
            ).join("")}
          </div>
          <button class="imb-btn" data-reset-keybindings type="button">Restore Defaults</button>
        </div>

        <!-- ── Multiplayer main view ── -->
        <div class="imb-pause-view hidden" data-pause-view="multiplayer">
          <div class="imb-settings-header">
            <button class="imb-btn imb-back-btn" data-mp-back="main" type="button">Back</button>
            <h3>Multiplayer</h3>
          </div>
          <div class="imb-mp-options">
            ${
              window.native?.canHostLan
                ? '<button class="imb-pause-option" data-mp-action="host" type="button">Host a Game</button>' +
                  '<button class="imb-pause-option" data-mp-action="browse" type="button">Find Games on LAN</button>'
                : ""
            }
            <button class="imb-pause-option" data-mp-action="join-ip" type="button">Join by Address</button>
          </div>
          <p class="imb-mp-hint">Play with others on your local network — no internet required.</p>
        </div>

        <!-- ── Host game view ── -->
        <div class="imb-pause-view hidden" data-pause-view="host-game">
          <div class="imb-settings-header">
            <button class="imb-btn imb-back-btn" data-mp-back="multiplayer" type="button">Back</button>
            <h3>Host a Game</h3>
          </div>
          <div class="imb-settings-stack">
            <div class="imb-input-row">
              <label for="mp-game-name">Game Name</label>
              <input class="imb-text-input" id="mp-game-name" type="text" maxlength="32" placeholder="Dark War" />
            </div>
            <div class="imb-input-row">
              <label for="mp-host-name">Your Name</label>
              <input class="imb-text-input" id="mp-host-name" type="text" maxlength="24" placeholder="Player" />
            </div>
            <div id="mp-host-status" class="imb-mp-status hidden" role="status" aria-live="polite"></div>
            <button class="imb-pause-option" id="mp-host-btn" type="button">Start Hosting</button>
            <button class="imb-pause-option" id="mp-resume" type="button">Resume Shared World by Name</button>
          </div>
        </div>

        <!-- ── Browse games view ── -->
        <div class="imb-pause-view hidden" data-pause-view="browse-games">
          <div class="imb-settings-header">
            <button class="imb-btn imb-back-btn" data-mp-back="multiplayer" type="button">Back</button>
            <h3>Find Games on LAN</h3>
          </div>
          <div class="imb-input-row">
            <label for="mp-browse-name">Your Name</label>
            <input class="imb-text-input" id="mp-browse-name" type="text" maxlength="24" placeholder="Player" />
          </div>
          <div id="mp-server-list" class="imb-server-list" aria-live="polite">
            <div class="imb-server-searching">Searching for games...</div>
          </div>
          <div id="mp-browse-status" class="imb-mp-status hidden" role="status" aria-live="polite"></div>
          <button class="imb-btn" id="mp-refresh-btn" type="button">Refresh</button>
        </div>

        <!-- ── Join by address view ── -->
        <div class="imb-pause-view hidden" data-pause-view="join-ip">
          <div class="imb-settings-header">
            <button class="imb-btn imb-back-btn" data-mp-back="multiplayer" type="button">Back</button>
            <h3>Join by Address</h3>
          </div>
          <div class="imb-settings-stack">
            <div class="imb-input-row">
              <label for="mp-join-name">Your Name</label>
              <input class="imb-text-input" id="mp-join-name" type="text" maxlength="24" placeholder="Player" />
            </div>
            <div class="imb-input-row">
              <label for="mp-join-address">Server Address</label>
              <input class="imb-text-input" id="mp-join-address" type="text" maxlength="255" placeholder="192.168.1.x or wss://..." autocapitalize="off" spellcheck="false" />
            </div>
            <div class="imb-input-row">
              <label for="mp-join-port">Port (optional)</label>
              <input class="imb-text-input" id="mp-join-port" type="text" maxlength="6" placeholder="7777" />
            </div>
            <div id="mp-join-status" class="imb-mp-status hidden" role="status" aria-live="polite"></div>
            <button class="imb-pause-option" id="mp-join-btn" type="button">Join Game</button>
          </div>
        </div>

        <!-- ── Lobby view ── -->
        <div class="imb-pause-view hidden" data-pause-view="lobby">
          <div class="imb-settings-header">
            <button class="imb-btn" id="mp-leave-btn" type="button">Leave</button>
            <h3 id="mp-lobby-title">Lobby</h3>
          </div>
          <div id="mp-lobby-status" class="imb-mp-lobby-status" role="status" aria-live="polite">Waiting for players...</div>
          <div id="mp-lobby-players" class="imb-lobby-players"></div>
          <div class="imb-lobby-actions">
            <button class="imb-pause-option" id="mp-start-btn" type="button" style="display:none">Start Game</button>
          </div>
          <div id="mp-lobby-hint" class="imb-mp-hint"></div>
        </div>

      </div>
    `;
  }

  // ── Listener attachment ─────────────────────────────────────────────────────────

  private attachListeners(): void {
    this.attachCloseButtons();
    this.attachSoundControls();
    this.attachThemeControls();
    this.attachZoomControls();
    this.attachSettingsNavigation();
    this.attachKeybindingControls();
    this.attachPauseMenuControls();
    this.attachMultiplayerControls();
    window.addEventListener("keydown", this.onKeyDown);
  }

  private attachCloseButtons(): void {
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = (btn as HTMLElement).dataset.close;
        if (id) this.modals.get(id)?.hide();
      });
    });
  }

  private attachSoundControls(): void {
    const sfxSlider = document.getElementById(
      "pause-sfx-volume",
    ) as HTMLInputElement | null;
    const musicSlider = document.getElementById(
      "pause-music-volume",
    ) as HTMLInputElement | null;

    sfxSlider?.addEventListener("input", () => {
      const percent = quantizeVolumePercent(
        Number.parseInt(sfxSlider.value, 10),
      );
      sfxSlider.value = String(percent);
      const volume = percent / 100;
      Sound.setVolume(volume);
      this.updatePreferences({ sfxVolume: volume });
      this.syncSoundControls();
    });

    musicSlider?.addEventListener("input", () => {
      const percent = quantizeVolumePercent(
        Number.parseInt(musicSlider.value, 10),
      );
      musicSlider.value = String(percent);
      const volume = percent / 100;
      Music.setVolume(volume);
      this.updatePreferences({ musicVolume: volume });
      this.syncSoundControls();
    });
  }

  private attachThemeControls(): void {
    document
      .querySelectorAll("[data-settings-theme-value]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const theme = (button as HTMLElement).dataset.settingsThemeValue;
          if (theme === "dark" || theme === "light") this.setTheme(theme);
        });
      });
  }

  private attachZoomControls(): void {
    document
      .querySelectorAll("#pause-dialog [data-zoom-value]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const zoom = Number.parseInt(
            (button as HTMLElement).dataset.zoomValue ?? "1",
            10,
          );
          if (zoom === 1 || zoom === 2 || zoom === 3) {
            this.updatePreferences({ zoom });
            this.syncSettingsControls();
          }
        });
      });
  }

  private attachSettingsNavigation(): void {
    document
      .querySelector("[data-open-keybindings]")
      ?.addEventListener("click", () => {
        this.setPauseMenuView("keybindings");
      });

    document
      .querySelector("[data-settings-back]")
      ?.addEventListener("click", () => {
        this.setPauseMenuView("main");
      });
  }

  private attachKeybindingControls(): void {
    document
      .querySelector("[data-keybindings-back]")
      ?.addEventListener("click", () => {
        this.setPauseMenuView("settings");
      });

    document
      .querySelector("[data-reset-keybindings]")
      ?.addEventListener("click", () => {
        this.updatePreferences({ keyBindings: { ...DEFAULT_KEY_BINDINGS } });
        this.syncKeybindingControls();
      });

    document.querySelectorAll("[data-keybinding-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const action = (button as HTMLElement).dataset.keybindingAction;
        if (this.isKeyBindingAction(action)) {
          this.listeningForKey =
            this.listeningForKey === action ? null : action;
          this.syncKeybindingControls();
        }
      });
    });
  }

  private attachPauseMenuControls(): void {
    document.querySelectorAll("[data-pause-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const action = (button as HTMLElement).dataset.pauseAction;
        const index = Number.parseInt(
          (button as HTMLElement).dataset.pauseIndex ?? "0",
          10,
        );
        if (this.isPauseMenuAction(action)) {
          this.pauseMenuSelection = index;
          this.activatePauseMenuSelection();
        }
      });
      button.addEventListener("mouseenter", () => {
        const index = Number.parseInt(
          (button as HTMLElement).dataset.pauseIndex ?? "0",
          10,
        );
        this.pauseMenuSelection = index;
        this.syncPauseMenu();
      });

      button.addEventListener("focus", () => {
        const index = Number.parseInt(
          (button as HTMLElement).dataset.pauseIndex ?? "0",
          10,
        );
        if (this.pauseMenuSelection !== index) {
          this.pauseMenuSelection = index;
          document
            .querySelectorAll<HTMLElement>("[data-pause-index]")
            .forEach((btn) => {
              const i = Number.parseInt(btn.dataset.pauseIndex ?? "0", 10);
              btn.classList.toggle("selected", i === index);
            });
        }
      });
    });
  }

  private attachMultiplayerControls(): void {
    // Back buttons for MP views
    document.querySelectorAll("[data-mp-back]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = (btn as HTMLElement).dataset.mpBack as PauseMenuView;
        this.setPauseMenuView(target);
      });
    });

    // MP main menu buttons
    document.querySelectorAll("[data-mp-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = (btn as HTMLElement).dataset.mpAction;
        if (action === "host") this.setPauseMenuView("host-game");
        else if (action === "browse") this.openBrowseView();
        else if (action === "join-ip") this.setPauseMenuView("join-ip");
      });
    });

    // Host game
    document.getElementById("mp-host-btn")?.addEventListener("click", () => {
      this.handleHostGame(false);
    });
    document.getElementById("mp-resume")?.addEventListener("click", () => {
      this.handleHostGame(true);
    });

    // Browse
    document.getElementById("mp-refresh-btn")?.addEventListener("click", () => {
      this.refreshServerList();
    });

    // Join by address
    document.getElementById("mp-join-btn")?.addEventListener("click", () => {
      this.handleJoinByIp();
    });

    // Lobby actions
    document.getElementById("mp-leave-btn")?.addEventListener("click", () => {
      this.handleLeaveLobby();
    });

    document.getElementById("mp-start-btn")?.addEventListener("click", () => {
      this.options.onMultiplayerStartGame?.();
    });
  }

  // ── Multiplayer action handlers ─────────────────────────────────────────────────

  private openBrowseView(): void {
    this.mpLastRenderedServerKey = SERVER_LIST_UNRENDERED;
    this.options.onMultiplayerStartDiscovery?.();
    this.setPauseMenuView("browse-games");
    this.refreshServerList();
    // Auto-refresh every 3 seconds
    if (this.mpRefreshTimer !== null) window.clearInterval(this.mpRefreshTimer);
    this.mpRefreshTimer = window.setInterval(
      () => this.refreshServerList(),
      3000,
    );
  }

  private async refreshServerList(): Promise<void> {
    const list = document.getElementById("mp-server-list");
    if (!list) return;

    try {
      const servers = await (this.options.onMultiplayerGetServers?.() ??
        Promise.resolve([]));
      this.renderServerList(list, servers);
    } catch {
      // Guarded like renderServerList: this runs on a 3s timer, and the list is
      // an aria-live region, so an unconditional rewrite would re-announce the
      // same error every tick for as long as scanning keeps failing.
      if (this.mpLastRenderedServerKey === SERVER_LIST_ERROR) return;
      this.mpLastRenderedServerKey = SERVER_LIST_ERROR;
      list.innerHTML =
        '<div class="imb-server-searching">Error scanning network.</div>';
    }
  }

  private renderServerList(
    container: HTMLElement,
    servers: DiscoveredServer[],
  ): void {
    const key = servers
      .map((s) => `${s.ip}:${s.port}:${s.players}:${s.phase}`)
      .join("|");
    if (key === this.mpLastRenderedServerKey) return;
    this.mpLastRenderedServerKey = key;

    if (servers.length === 0) {
      container.innerHTML =
        '<div class="imb-server-searching">No games found — make sure your host is running.</div>';
      return;
    }

    // LAN discovery data is untrusted (see electron/discovery-packet.js).
    // Escape every string and coerce every number again here — the main process
    // sanitizes at ingest, but this template is what actually reaches the DOM.
    container.innerHTML = servers
      .map(
        (s, i) => `
      <div class="imb-server-entry">
        <div class="imb-server-info">
          <span class="imb-server-name">${escapeHtml(String(s.name))}</span>
          <span class="imb-server-meta">${escapeHtml(String(s.host))} · ${Number(s.players) || 0}/${Number(s.maxPlayers) || 0} players · ${escapeHtml(String(s.phase))}</span>
        </div>
        <button class="imb-btn imb-server-join-btn" data-server-index="${i}" type="button">Join</button>
      </div>
    `,
      )
      .join("");

    container.querySelectorAll("[data-server-index]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number.parseInt(
          (btn as HTMLElement).dataset.serverIndex ?? "0",
          10,
        );
        const server = servers[idx];
        if (!server) return;
        const nameInput = document.getElementById(
          "mp-browse-name",
        ) as HTMLInputElement | null;
        const playerName = sanitizeName(nameInput?.value ?? "Player");
        this.mpPlayerName = playerName;
        this.joinServer("browse", server.ip, String(server.port), playerName);
      });
    });
  }

  private handleHostGame(resume: boolean): void {
    const gameNameInput = document.getElementById(
      "mp-game-name",
    ) as HTMLInputElement | null;
    const playerNameInput = document.getElementById(
      "mp-host-name",
    ) as HTMLInputElement | null;

    const gameName = gameNameInput?.value.trim().slice(0, 32) || "Dark War";
    const playerName = sanitizeName(playerNameInput?.value ?? "") || "Player";

    this.mpGameName = gameName;
    this.mpPlayerName = playerName;

    this.setMpStatus("host", "Starting server...");
    this.options.onMultiplayerHost?.(gameName, playerName, resume);
  }

  private handleJoinByIp(): void {
    const nameInput = document.getElementById(
      "mp-join-name",
    ) as HTMLInputElement | null;
    const addressInput = document.getElementById(
      "mp-join-address",
    ) as HTMLInputElement | null;
    const portInput = document.getElementById(
      "mp-join-port",
    ) as HTMLInputElement | null;

    const playerName = sanitizeName(nameInput?.value ?? "") || "Player";
    this.mpPlayerName = playerName;
    this.joinServer(
      "join",
      addressInput?.value ?? "",
      portInput?.value ?? "",
      playerName,
    );
  }

  private joinServer(
    view: "browse" | "join",
    address: string,
    port: string,
    playerName: string,
  ): void {
    const server = resolveServerAddress(address, port, currentPageProtocol());
    if (!server.ok) {
      this.setMpStatus(view, server.error);
      return;
    }
    this.setMpStatus(view, "Connecting...");
    this.options.onMultiplayerJoin?.(server.url, playerName);
  }

  private handleLeaveLobby(): void {
    if (this.mpRefreshTimer !== null) {
      window.clearInterval(this.mpRefreshTimer);
      this.mpRefreshTimer = null;
    }
    this.options.onMultiplayerStopDiscovery?.();
    this.options.onMultiplayerLeaveLobby?.();
    this.mpConnectionState = "disconnected";
    this.mpLobbyPlayers = [];
    this.mpCachedLocalIps = null;
    this.setPauseMenuView("multiplayer");
  }

  private setMpStatus(view: "host" | "browse" | "join", message: string): void {
    const id =
      view === "host"
        ? "mp-host-status"
        : view === "browse"
          ? "mp-browse-status"
          : "mp-join-status";
    const el = document.getElementById(id);
    if (!el) return;
    setStatusText(el, message);
  }

  // ── Public API for multiplayer state updates ────────────────────────────────────

  public setMultiplayerConnectionState(
    state: "disconnected" | "connecting" | "lobby" | "playing",
  ): void {
    this.mpConnectionState = state;

    if (state === "connecting") {
      this.setMpStatus("host", "Connecting...");
      this.setMpStatus("browse", "Connecting...");
      this.setMpStatus("join", "Connecting...");
    } else if (state === "lobby") {
      // Transition to lobby view
      if (this.mpRefreshTimer !== null) {
        window.clearInterval(this.mpRefreshTimer);
        this.mpRefreshTimer = null;
      }
      this.setPauseMenuView("lobby");
      this.syncLobbyView();
    } else if (state === "playing") {
      // Game is starting — close the menu
      this.closePauseMenu(true);
    } else if (state === "disconnected") {
      this.setMpStatus("host", "");
      this.setMpStatus("browse", "");
      this.setMpStatus("join", "");
    }
  }

  public updateLobbyState(
    players: LobbyPlayer[],
    isHost: boolean,
    phase: "lobby" | "playing",
  ): void {
    this.mpLobbyPlayers = players;
    this.mpIsHost = isHost;

    if (phase === "playing" && this.mpConnectionState !== "playing") {
      this.mpConnectionState = "playing";
      this.closePauseMenu(true);
      return;
    }

    if (this.pauseMenuView === "lobby") {
      this.syncLobbyView();
    }
  }

  public setMultiplayerStatusMessage(message: string): void {
    // Show in current MP view if applicable
    const view = this.pauseMenuView;
    if (view === "host-game") this.setMpStatus("host", message);
    else if (view === "browse-games") this.setMpStatus("browse", message);
    else if (view === "join-ip") this.setMpStatus("join", message);
    else if (view === "lobby") {
      const status = document.getElementById("mp-lobby-status");
      if (status) setStatusText(status, message);
    }
  }

  // ── Lobby sync ──────────────────────────────────────────────────────────────────

  private syncLobbyView(): void {
    const lobbyTitle = document.getElementById("mp-lobby-title");
    const lobbyStatus = document.getElementById("mp-lobby-status");
    const lobbyPlayers = document.getElementById("mp-lobby-players");
    const startBtn = document.getElementById(
      "mp-start-btn",
    ) as HTMLButtonElement | null;
    const lobbyHint = document.getElementById("mp-lobby-hint");

    if (lobbyTitle) {
      lobbyTitle.textContent = this.mpIsHost
        ? `${this.mpGameName} — Lobby`
        : "Lobby";
    }

    if (lobbyStatus) {
      // syncLobbyView re-runs on every lobby message, so go through
      // setStatusText — an unguarded write would re-announce the unchanged
      // population to a screen reader each time.
      setStatusText(
        lobbyStatus,
        this.mpIsHost
          ? this.mpLobbyPlayers.length === 1
            ? "Waiting for others to join..."
            : `${this.mpLobbyPlayers.length} players connected`
          : "Waiting for host to start...",
      );
    }

    if (lobbyPlayers) {
      lobbyPlayers.innerHTML = this.mpLobbyPlayers
        .map(
          (p) => `
        <div class="imb-lobby-player ${p.isHost ? "is-host" : ""}">
          <span class="imb-lobby-player-name">${escapeHtml(p.name)}</span>
          ${p.isHost ? '<span class="imb-lobby-host-badge">HOST</span>' : ""}
        </div>
      `,
        )
        .join("");
    }

    if (startBtn) {
      startBtn.style.display = this.mpIsHost ? "" : "none";
      startBtn.disabled = this.mpLobbyPlayers.length < 1;
    }

    if (lobbyHint) {
      if (this.mpIsHost) {
        if (this.mpCachedLocalIps !== null) {
          lobbyHint.textContent =
            this.mpCachedLocalIps.length > 0
              ? `Others can find your game on the LAN, or join at: ${this.mpCachedLocalIps[0]}:7777`
              : "";
        } else {
          const native = (
            window as Window & {
              native?: { serverGetLocalIps?: () => Promise<string[]> };
            }
          ).native;
          native
            ?.serverGetLocalIps?.()
            .then((ips) => {
              this.mpCachedLocalIps = ips ?? [];
              if (lobbyHint && this.mpCachedLocalIps.length > 0) {
                lobbyHint.textContent = `Others can find your game on the LAN, or join at: ${this.mpCachedLocalIps[0]}:7777`;
              }
            })
            .catch(() => {
              this.mpCachedLocalIps = [];
            });
        }
      } else {
        lobbyHint.textContent = "";
      }
    }
  }

  // ── Key handling ─────────────────────────────────────────────────────────────────

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (this.isPauseMenuOpen()) {
      if (this.handlePauseMenuKeyDown(event)) return;
    }

    if (!matchesBinding(event, "gameMenu", this.preferences)) return;

    const openModals = Array.from(this.modals.values()).filter((m) =>
      m.isOpen(),
    );
    const activeModal = openModals[openModals.length - 1];
    if (!activeModal) {
      if (this.options.pausesGame) {
        event.preventDefault();
        this.openPauseMenu();
      }
      return;
    }

    event.preventDefault();
    activeModal.hide();
  }

  private handlePauseMenuKeyDown(event: KeyboardEvent): boolean {
    if (this.listeningForKey) {
      event.preventDefault();
      const binding = bindingFromEvent(event);
      if (!binding) return true;
      this.assignKeyBinding(this.listeningForKey, binding);
      this.listeningForKey = null;
      this.syncKeybindingControls();
      return true;
    }

    if (
      event.target instanceof HTMLElement &&
      (event.target.matches("input, textarea, select") ||
        event.target.isContentEditable) &&
      !matchesBinding(event, "gameMenu", this.preferences)
    )
      return false;
    for (const [action, callback] of [
      ["save", this.options.allowSaveLoad ? this.options.onSave : undefined],
      ["load", this.options.allowSaveLoad ? this.options.onLoad : undefined],
      ["newGame", this.options.onNewGame],
    ] as const) {
      if (matchesBinding(event, action, this.preferences)) {
        event.preventDefault();
        if (!event.repeat) callback?.();
        return true;
      }
    }

    const isMultiplayerView =
      this.pauseMenuView === "multiplayer" ||
      this.pauseMenuView === "host-game" ||
      this.pauseMenuView === "browse-games" ||
      this.pauseMenuView === "join-ip" ||
      this.pauseMenuView === "lobby";

    if (this.pauseMenuView !== "main") {
      if (matchesBinding(event, "gameMenu", this.preferences)) {
        event.preventDefault();
        if (this.pauseMenuView === "keybindings")
          this.setPauseMenuView("settings");
        else if (this.pauseMenuView === "settings")
          this.setPauseMenuView("main");
        else if (isMultiplayerView) {
          if (this.pauseMenuView === "lobby") {
            // Don't navigate away from lobby with Escape
          } else if (
            this.pauseMenuView === "host-game" ||
            this.pauseMenuView === "browse-games" ||
            this.pauseMenuView === "join-ip"
          ) {
            this.setPauseMenuView("multiplayer");
          } else {
            this.setPauseMenuView("main");
          }
        } else {
          this.setPauseMenuView("main");
        }
        return true;
      }
      return false;
    }

    const isPreviousKey =
      matchesBinding(event, "menuUp", this.preferences) ||
      matchesBinding(event, "menuLeft", this.preferences);
    const isNextKey =
      matchesBinding(event, "menuDown", this.preferences) ||
      matchesBinding(event, "menuRight", this.preferences);

    if (isPreviousKey || isNextKey) {
      event.preventDefault();
      this.movePauseSelection(isPreviousKey ? -1 : 1);
      return true;
    }

    if (matchesBinding(event, "confirm", this.preferences)) {
      event.preventDefault();
      this.activatePauseMenuSelection();
      return true;
    }

    if (matchesBinding(event, "gameMenu", this.preferences)) {
      event.preventDefault();
      if (this.pauseMenuMessage) {
        this.pauseMenuMessage = null;
        this.syncPauseMenu();
        return true;
      }
      if (this.options.allowPauseMenuClose === false) return true;
      this.closePauseMenu();
      return true;
    }

    return false;
  }

  // ── Pause menu logic ─────────────────────────────────────────────────────────────

  private movePauseSelection(delta: number): void {
    this.pauseMenuMessage = null;
    let nextSelection = this.pauseMenuSelection;
    for (let i = 0; i < this.pauseItems.length; i++) {
      nextSelection =
        (nextSelection + delta + this.pauseItems.length) %
        this.pauseItems.length;
      if (this.isPauseItemEnabled(this.pauseItems[nextSelection])) {
        this.pauseMenuSelection = nextSelection;
        this.shouldFocusPauseMenu = true;
        break;
      }
    }
    this.syncPauseMenu();
  }

  private activatePauseMenuSelection(): void {
    const selectedItem = this.pauseItems[this.pauseMenuSelection];
    if (!this.isPauseItemEnabled(selectedItem)) {
      this.showPauseMessage("No game in progress");
      return;
    }

    switch (selectedItem.action) {
      case "new-game":
        this.closePauseMenu(true);
        this.options.onNewGame?.();
        return;
      case "continue":
        this.closePauseMenu(true);
        this.options.onContinue?.();
        return;
      case "save":
        this.closePauseMenu(true);
        this.options.onSave?.();
        return;
      case "load":
        this.closePauseMenu(true);
        this.options.onLoad?.();
        return;
      case "multiplayer":
        if (this.mpConnectionState === "lobby") {
          this.setPauseMenuView("lobby");
          this.syncLobbyView();
        } else {
          this.setPauseMenuView("multiplayer");
        }
        return;
      case "settings":
        this.setPauseMenuView("settings");
        return;
      case "quit":
        this.options.onQuit?.();
        return;
    }
  }

  private showPauseMessage(message: string): void {
    this.pauseMenuMessage = message;
    this.syncPauseMenu();
  }

  private syncPauseMenu(): void {
    this.syncPauseDialogPresentation();

    document
      .querySelectorAll<HTMLElement>("#pause-dialog [data-initial-focus]")
      .forEach((el) => el.removeAttribute("data-initial-focus"));

    document
      .querySelectorAll<HTMLElement>("[data-pause-view]")
      .forEach((view) => {
        view.classList.toggle(
          "hidden",
          view.dataset.pauseView !== this.pauseMenuView,
        );
      });

    document
      .querySelectorAll<HTMLElement>("[data-pause-index]")
      .forEach((button) => {
        const index = Number.parseInt(button.dataset.pauseIndex ?? "0", 10);
        const item = this.pauseItems[index];
        const isSelected = index === this.pauseMenuSelection;
        const isEnabled = item ? this.isPauseItemEnabled(item) : true;
        button.classList.toggle("selected", isSelected);
        button.classList.toggle("disabled", !isEnabled);
        if (button instanceof HTMLButtonElement) button.disabled = !isEnabled;
        if (this.pauseMenuView === "main" && isSelected && isEnabled) {
          button.dataset.initialFocus = "true";
        }
      });

    const message = document.getElementById("pause-menu-message");
    if (message) {
      message.textContent = this.pauseMenuMessage ?? "";
      message.classList.toggle("hidden", !this.pauseMenuMessage);
    }

    if (
      this.pauseMenuView === "settings" ||
      this.pauseMenuView === "keybindings"
    ) {
      this.syncSettingsControls();
    }
    if (this.pauseMenuView === "keybindings") {
      this.syncKeybindingControls();
    }
    if (this.pauseMenuView === "lobby") this.syncLobbyView();
    if (this.pauseMenuView === "browse-games") {
      // Populate name input from stored player name
      const nameInput = document.getElementById(
        "mp-browse-name",
      ) as HTMLInputElement | null;
      if (nameInput && !nameInput.value) nameInput.value = this.mpPlayerName;
    }
    if (this.pauseMenuView === "host-game") {
      const gameNameInput = document.getElementById(
        "mp-game-name",
      ) as HTMLInputElement | null;
      const hostNameInput = document.getElementById(
        "mp-host-name",
      ) as HTMLInputElement | null;
      if (gameNameInput && !gameNameInput.value)
        gameNameInput.value = this.mpGameName;
      if (hostNameInput && !hostNameInput.value)
        hostNameInput.value = this.mpPlayerName;
    }
    if (this.pauseMenuView === "join-ip") {
      const nameInput = document.getElementById(
        "mp-join-name",
      ) as HTMLInputElement | null;
      if (nameInput && !nameInput.value) nameInput.value = this.mpPlayerName;
    }

    if (this.pauseMenuView !== "main") {
      const visibleView = document.querySelector<HTMLElement>(
        `[data-pause-view="${this.pauseMenuView}"]`,
      );
      const focusTarget = visibleView?.querySelector<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])",
      );
      focusTarget?.setAttribute("data-initial-focus", "true");
    }

    if (this.shouldFocusPauseMenu) {
      this.shouldFocusPauseMenu = false;
      document
        .querySelector<HTMLElement>("#pause-dialog [data-initial-focus='true']")
        ?.focus();
    }
  }

  // ── Settings sync ──────────────────────────────────────────────────────────────

  private syncSoundControls(): void {
    const sfxSlider = document.getElementById(
      "pause-sfx-volume",
    ) as HTMLInputElement | null;
    const musicSlider = document.getElementById(
      "pause-music-volume",
    ) as HTMLInputElement | null;
    const sfxLabel = document.getElementById("pause-sfx-vol-label");
    const musicLabel = document.getElementById("pause-music-vol-label");

    if (sfxSlider) {
      const volume = quantizeVolumePercent(this.preferences.sfxVolume * 100);
      sfxSlider.value = String(volume);
      if (sfxLabel) sfxLabel.textContent = `${volume}%`;
    }
    if (musicSlider) {
      const volume = quantizeVolumePercent(this.preferences.musicVolume * 100);
      musicSlider.value = String(volume);
      if (musicLabel) musicLabel.textContent = `${volume}%`;
    }
    this.syncThemeButtons();
  }

  private syncThemeButtons(): void {
    const currentTheme = this.preferences.theme;
    document
      .querySelectorAll("[data-settings-theme-value]")
      .forEach((button) => {
        const isSelected =
          (button as HTMLElement).dataset.settingsThemeValue === currentTheme;
        button.classList.toggle("selected", isSelected);
        button.setAttribute("aria-pressed", String(isSelected));
      });
  }

  private syncSettingsControls(): void {
    this.syncSoundControls();
    document
      .querySelectorAll("#pause-dialog [data-zoom-value]")
      .forEach((button) => {
        const zoom = Number.parseInt(
          (button as HTMLElement).dataset.zoomValue ?? "1",
          10,
        );
        const isSelected = zoom === this.preferences.zoom;
        button.classList.toggle("selected", isSelected);
        button.setAttribute("aria-pressed", String(isSelected));
      });
  }

  private syncKeybindingControls(): void {
    document
      .querySelectorAll<HTMLButtonElement>("[data-keybinding-action]")
      .forEach((button) => {
        const action = button.dataset.keybindingAction;
        if (!this.isKeyBindingAction(action)) return;
        button.textContent =
          this.listeningForKey === action
            ? "Press a key (click to cancel)"
            : keyCodeToLabel(this.preferences.keyBindings[action]);
        button.classList.toggle("listening", this.listeningForKey === action);
      });

    const guideList = document.querySelector<HTMLElement>(
      "[data-controls-guide-list]",
    );
    if (guideList) {
      renderControlsGuideHints<HTMLLIElement>(
        guideList,
        this.preferences.keyBindings,
        document,
      );
    }
  }

  // ── Preferences ────────────────────────────────────────────────────────────────

  /** Synchronize preferences changed through another settings surface. */
  public setPreferences(preferences: UserPreferences): void {
    this.preferences = {
      ...preferences,
      keyBindings: { ...preferences.keyBindings },
    };
    this.syncSettingsControls();
    this.syncThemeButtons();
    this.syncKeybindingControls();
  }

  private updatePreferences(next: Partial<UserPreferences>): void {
    this.preferences = {
      ...this.preferences,
      ...next,
      keyBindings: next.keyBindings
        ? { ...next.keyBindings }
        : { ...this.preferences.keyBindings },
    };
    Sound.setVolume(this.preferences.sfxVolume);
    Music.setVolume(this.preferences.musicVolume);
    this.applyTheme(this.preferences.theme);
    this.options.onPreferencesChange?.({
      ...this.preferences,
      keyBindings: { ...this.preferences.keyBindings },
    });
  }

  private applyTheme(theme: ThemeMode): void {
    document.documentElement.dataset.theme = theme;
  }

  private setTheme(theme: ThemeMode): void {
    this.updatePreferences({ theme });
    this.syncThemeButtons();
  }

  // ── View switching ─────────────────────────────────────────────────────────────

  private syncPauseDialogPresentation(): void {
    const pauseDialog = this.modals.get("pause-dialog");
    if (!pauseDialog) return;

    const isMainMenuSubdialog =
      this.options.mainMenuPresentation && this.pauseMenuView !== "main";
    const isMainMenuPresentation =
      this.options.mainMenuPresentation && this.pauseMenuView === "main";
    const wasMainMenuSubdialog = pauseDialog.element.classList.contains(
      "imb-main-menu-subdialog",
    );
    pauseDialog.element.classList.toggle(
      "imb-main-menu-dialog",
      isMainMenuPresentation,
    );
    pauseDialog.element.classList.toggle(
      "imb-main-menu-subdialog",
      isMainMenuSubdialog,
    );

    const dialogTitle =
      this.pauseMenuView === "main"
        ? "Dark War"
        : this.pauseMenuView === "settings" ||
            this.pauseMenuView === "keybindings"
          ? "Settings"
          : "Multiplayer";
    const title = pauseDialog.element.querySelector(".imb-dialog-title");
    if (title) title.textContent = dialogTitle;
    const closeButton = pauseDialog.element.querySelector(".imb-dialog-close");
    closeButton?.setAttribute("aria-label", `Close ${dialogTitle}`);

    if (wasMainMenuSubdialog !== isMainMenuSubdialog && pauseDialog.isOpen()) {
      pauseDialog.recenter();
    }
  }

  private setPauseMenuView(view: PauseMenuView): void {
    if (this.pauseMenuView === "browse-games" && view !== "browse-games") {
      if (this.mpRefreshTimer !== null) {
        window.clearInterval(this.mpRefreshTimer);
        this.mpRefreshTimer = null;
      }
      this.options.onMultiplayerStopDiscovery?.();
    }
    this.pauseMenuView = view;
    this.pauseMenuMessage = null;
    this.listeningForKey = null;
    this.shouldFocusPauseMenu = true;
    this.syncPauseMenu();
  }

  // ── Key binding assignment ─────────────────────────────────────────────────────

  private assignKeyBinding(action: KeyBindingAction, code: string): void {
    const keyBindings = { ...this.preferences.keyBindings };
    for (const definition of KEY_BINDING_DEFINITIONS) {
      if (
        definition.action !== action &&
        (keyBindingContext(definition.action) === keyBindingContext(action) ||
          definition.action === "interact" ||
          definition.action === "gameMenu" ||
          action === "interact" ||
          action === "gameMenu") &&
        keyBindings[definition.action] === code
      ) {
        keyBindings[definition.action] = this.preferences.keyBindings[action];
      }
    }
    keyBindings[action] = code;
    this.updatePreferences({ keyBindings });
  }

  // ── Type guards ────────────────────────────────────────────────────────────────

  private isPauseMenuAction(
    action: string | undefined,
  ): action is PauseMenuAction {
    return this.pauseItems.some((item) => item.action === action);
  }

  private isPauseItemEnabled(item: PauseMenuItem): boolean {
    return item.action !== "continue" || this.canContinue;
  }

  private isKeyBindingAction(
    action: string | undefined,
  ): action is KeyBindingAction {
    return KEY_BINDING_DEFINITIONS.some(
      (definition) => definition.action === action,
    );
  }

  // ── Modal management ──────────────────────────────────────────────────────────

  private registerModal(modal: RetroModal): void {
    document.body.appendChild(modal.element);
    this.modals.set(modal.element.id, modal);
  }

  private isPauseMenuOpen(): boolean {
    return this.modals.get("pause-dialog")?.isOpen() ?? false;
  }

  private showModal(id: string): void {
    this.modals.get(id)?.show();
    this.syncModalState();
  }

  private handleModalClosed(): void {
    if (this.pauseMenuView === "browse-games") {
      if (this.mpRefreshTimer !== null) {
        window.clearInterval(this.mpRefreshTimer);
        this.mpRefreshTimer = null;
      }
      this.options.onMultiplayerStopDiscovery?.();
    }
    this.syncModalState();
  }

  private syncModalState(): void {
    const hasOpenModal = Array.from(this.modals.values()).some((m) =>
      m.isOpen(),
    );
    this.scrim.classList.toggle("hidden", !hasOpenModal);
    document.body.classList.toggle("imb-modal-open", hasOpenModal);
    if (this.options.pausesGame) {
      this.options.onModalStateChange?.(hasOpenModal);
    }
  }

  private getInitialPauseSelection(): number {
    const continueIndex = this.pauseItems.findIndex(
      (item) => item.action === "continue" && this.isPauseItemEnabled(item),
    );
    if (continueIndex >= 0) return continueIndex;
    return Math.max(
      0,
      this.pauseItems.findIndex((item) => this.isPauseItemEnabled(item)),
    );
  }

  // ── Public API ─────────────────────────────────────────────────────────────────

  public openSoundDialog(): void {
    this.openPauseMenu("settings");
  }

  public openAboutDialog(): void {
    this.aboutDialogOpener = captureFocusOpener();
    this.showModal("about-dialog");
  }

  public openPauseMenu(view: PauseMenuView = "main"): void {
    if (!this.modals.get("pause-dialog")?.isOpen()) {
      this.pauseMenuOpener = captureFocusOpener();
    }
    this.pauseMenuView = view;
    this.pauseMenuSelection = this.getInitialPauseSelection();
    this.pauseMenuMessage = null;
    this.listeningForKey = null;
    this.shouldFocusPauseMenu = true;
    this.syncPauseDialogPresentation();
    this.showModal("pause-dialog");
    this.syncPauseMenu();
  }

  public closePauseMenu(force = false): void {
    if (!force && this.options.allowPauseMenuClose === false) return;
    this.modals.get("pause-dialog")?.hide();
  }

  public setContinueEnabled(enabled: boolean): void {
    this.canContinue = enabled;
    if (!this.isPauseItemEnabled(this.pauseItems[this.pauseMenuSelection])) {
      this.pauseMenuSelection = this.getInitialPauseSelection();
    }
    this.syncPauseMenu();
  }

  public setPlayerName(name: string): void {
    this.mpPlayerName = name;
  }

  public dispose(): void {
    if (this.mpRefreshTimer !== null) {
      window.clearInterval(this.mpRefreshTimer);
      this.mpRefreshTimer = null;
    }
    this.options.onMultiplayerStopDiscovery?.();
    window.removeEventListener("keydown", this.onKeyDown);
    for (const modal of this.modals.values()) modal.dispose();
    this.modals.clear();
    this.scrim.remove();
    document.body.classList.remove("imb-modal-open");
    this.options.onModalStateChange?.(false);
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────────

export interface ControlsGuideItemLike {
  textContent: string | null;
  setAttribute(name: string, value: string): void;
}

export interface ControlsGuideListLike<TItem extends ControlsGuideItemLike> {
  replaceChildren(...nodes: TItem[]): void;
}

export interface ControlsGuideDocumentLike<
  TItem extends ControlsGuideItemLike,
> {
  createElement(tagName: "li"): TItem;
}

/**
 * Render or refresh the ordered first-play controls guide list from the active
 * keybindings without duplicating items or shifting focus.
 */
export function renderControlsGuideHints<TItem extends ControlsGuideItemLike>(
  list: ControlsGuideListLike<TItem>,
  keyBindings: FirstPlayHintBindings,
  doc: ControlsGuideDocumentLike<TItem>,
): void {
  const hints = buildFirstPlayHints(keyBindings);
  const items = hints.map((hint) => {
    const item = doc.createElement("li");
    item.setAttribute("data-controls-guide-hint", hint.id);
    item.textContent = hint.text;
    return item;
  });
  list.replaceChildren(...items);
}

function sanitizeName(name: string): string {
  return name.trim().slice(0, 24);
}
