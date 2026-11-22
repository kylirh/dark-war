/** Player-local controls and cabinet records for Everett's Beacon Relay. */

import {
  RELAY_DIRECTIONS,
  RELAY_SECTORS,
  RELAY_WIDTH,
  RelayRun,
  relayPower,
  relayScore,
  startRelaySector,
  turnRelay,
} from "../../engine/content/beacon-relay";
import { SignView } from "../../engine/types";
import { matchesBinding } from "./preferences";

import { Sound, SoundEffect } from "./sound";

const RECORD_KEY = "dark-war.beacon-relay.records.v1";

function readRecords(): number[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(RECORD_KEY) ?? "[]",
    );
    if (Array.isArray(parsed)) {
      return RELAY_SECTORS.map((_, index) => {
        const value = parsed[index];
        return Number.isSafeInteger(value) && value >= 0 ? value : 0;
      });
    }
  } catch {
    // The cabinet can still be played when browser storage is unavailable.
  }
  return RELAY_SECTORS.map(() => 0);
}

export class ArcadePanel {
  private readonly dialog = document.createElement("dialog");
  private readonly board: HTMLElement;
  private readonly meters: HTMLElement;
  private readonly status: HTMLElement;
  private readonly next: HTMLButtonElement;
  private readonly sector: HTMLSelectElement;
  private readonly buttons: HTMLButtonElement[];
  private records = readRecords();
  private run = startRelaySector(0);
  private cursor = 0;
  private viewId?: string;
  private onClose?: () => void;
  private readonly onKeyDown = (event: KeyboardEvent): void =>
    this.handleKey(event);

  constructor() {
    this.dialog.className = "relay-cabinet";
    this.dialog.setAttribute("aria-labelledby", "relay-name");
    this.dialog.innerHTML = `
      <header class="relay-marquee">
        <div><p>Everett’s Arcade</p><h2 id="relay-name">Beacon Relay</h2></div>
        <button type="button" data-exit class="relay-button">Exit cabinet</button>
      </header>
      <section class="relay-screen">
        <div class="relay-toolbar">
          <label>Sector <select data-sector></select></label>
          <p data-meters></p>
        </div>
        <div class="relay-board" aria-label="Circuit board"></div>
        <p class="relay-status" data-status role="status"></p>
      </section>
      <footer class="relay-controls">
        <p>Connect the sun to every beacon. Click or press Enter to turn a relay. Shift-click or Q reverses it. Arrow keys move between relays.</p>
        <div>
          <button type="button" class="relay-button" data-restart>Restart sector</button>
          <button type="button" class="relay-button relay-primary" data-next hidden>Next sector</button>
        </div>
      </footer>`;
    this.board = this.dialog.querySelector<HTMLElement>(".relay-board")!;
    this.meters = this.dialog.querySelector<HTMLElement>("[data-meters]")!;
    this.status = this.dialog.querySelector<HTMLElement>("[data-status]")!;
    this.next = this.dialog.querySelector<HTMLButtonElement>("[data-next]")!;
    this.sector =
      this.dialog.querySelector<HTMLSelectElement>("[data-sector]")!;

    this.buttons = Array.from({ length: RELAY_WIDTH ** 2 }, (_, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "relay-tile";
      button.addEventListener("focus", () => this.setCursor(index));
      button.addEventListener("click", (event) =>
        this.rotate(index, event.shiftKey ? -1 : 1),
      );
      this.board.appendChild(button);
      return button;
    });
    for (const [index, sector] of RELAY_SECTORS.entries()) {
      this.sector.add(new Option(sector.name, String(index)));
    }
    this.sector.addEventListener("change", () =>
      this.begin(Number(this.sector.value), false),
    );
    this.dialog
      .querySelector("[data-restart]")
      ?.addEventListener("click", () => this.begin(this.run.sector));
    this.dialog
      .querySelector("[data-exit]")
      ?.addEventListener("click", () => this.onClose?.());
    this.next.addEventListener("click", () => this.begin(this.run.sector + 1));
    this.dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.onClose?.();
    });
    document.body.appendChild(this.dialog);
    window.addEventListener("keydown", this.onKeyDown, true);
  }

  /** Open only when requested by the world interaction, and hold one run per visit. */
  update(view: SignView | undefined, onClose: () => void): void {
    this.onClose = onClose;
    if (!view) {
      if (this.dialog.open) {
        this.dialog.close();
        document.getElementById("game")?.focus();
      }
      this.viewId = undefined;
      return;
    }
    if (view.id === this.viewId) return;
    this.viewId = view.id;
    if (!this.dialog.open) this.dialog.showModal();
    this.begin(0);
  }

  /** Whether the cabinet currently owns focus and game input. */
  isOpen(): boolean {
    return this.dialog.open;
  }

  /** Remove the dialog and its global capture handler. */
  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown, true);
    if (this.dialog.open) this.dialog.close();
    this.dialog.remove();
  }

  private begin(sector: number, focusBoard = true): void {
    this.run = startRelaySector(sector);
    this.sector.value = String(sector);
    this.cursor = this.run.tiles.findIndex((tile) => tile?.kind === "relay");
    this.render();
    if (focusBoard) this.buttons[this.cursor].focus();
  }

  private rotate(index: number, direction: 1 | -1): void {
    const next = turnRelay(this.run, index, direction);
    if (next === this.run) return;
    this.run = next;
    const score = relayScore(next);
    Sound.play(score > 0 ? SoundEffect.LEVEL_REVEAL : SoundEffect.CLICK);
    if (score > this.records[next.sector]) {
      const stored = readRecords();
      this.records = this.records.map((value, index) =>
        Math.max(value, stored[index]),
      );
      this.records[next.sector] = Math.max(this.records[next.sector], score);
      try {
        localStorage.setItem(RECORD_KEY, JSON.stringify(this.records));
      } catch {
        // Keep the record visible until the app closes if storage is blocked.
      }
    }
    this.render();
    if (score && !this.next.hidden) this.next.focus();
  }

  private render(): void {
    const power = relayPower(this.run.tiles);
    const complete = power.lit === power.total;
    for (const [index, button] of this.buttons.entries()) {
      const tile = this.run.tiles[index];
      button.disabled = tile?.kind !== "relay";
      button.tabIndex = index === this.cursor ? 0 : -1;
      button.dataset.kind = tile?.kind ?? "blank";
      button.dataset.powered = String(power.tiles.has(index));
      button.replaceChildren();
      if (!tile) continue;
      const directions = RELAY_DIRECTIONS.filter(({ bit }) => tile.ports & bit);
      button.setAttribute(
        "aria-label",
        `${tile.kind}, row ${Math.floor(index / RELAY_WIDTH) + 1}, column ${(index % RELAY_WIDTH) + 1}, ${directions.map(({ name }) => name).join(", ")}, ${power.tiles.has(index) ? "powered" : "unpowered"}`,
      );
      for (const direction of directions) {
        const line = document.createElement("i");
        line.className = `relay-port relay-${direction.name}`;
        button.appendChild(line);
      }
      const center = document.createElement("span");
      center.className = "relay-center";
      center.textContent =
        tile.kind === "source" ? "☀" : tile.kind === "beacon" ? "✦" : "";
      button.appendChild(center);
    }
    this.meters.textContent = `Charge ${this.run.movesLeft} · Lights ${power.lit}/${power.total} · Best ${this.records[this.run.sector] || "—"}`;
    const final = this.run.sector === RELAY_SECTORS.length - 1;
    const allCleared = this.records.every((score) => score > 0);
    this.next.hidden = !complete || final;
    this.status.textContent = complete
      ? `${final && allCleared ? "The whole neighborhood is glowing!" : "Sector lit!"} Score ${relayScore(this.run).toLocaleString()}.`
      : this.run.movesLeft === 0
        ? "Battery empty. Restart this sector to try a shorter route."
        : `${power.lit} of ${power.total} beacons lit.`;
  }

  private setCursor(index: number): void {
    this.buttons[this.cursor].tabIndex = -1;
    this.cursor = index;
    this.buttons[index].tabIndex = 0;
  }

  private handleKey(event: KeyboardEvent): void {
    if (!this.dialog.open) return;
    event.stopImmediatePropagation();
    if (matchesBinding(event, "gameMenu")) {
      event.preventDefault();
      this.onClose?.();
      return;
    }

    const target = event.target;
    if (!(target instanceof Node) || !this.board.contains(target)) return;
    const direction = RELAY_DIRECTIONS.find(
      ({ name }) =>
        event.key ===
        {
          north: "ArrowUp",
          east: "ArrowRight",
          south: "ArrowDown",
          west: "ArrowLeft",
        }[name],
    );
    if (direction) {
      event.preventDefault();
      let x = (this.cursor % RELAY_WIDTH) + direction.dx;
      let y = Math.floor(this.cursor / RELAY_WIDTH) + direction.dy;
      while (x >= 0 && y >= 0 && x < RELAY_WIDTH && y < RELAY_WIDTH) {
        const button = this.buttons[y * RELAY_WIDTH + x];
        if (!button.disabled) {
          button.focus();
          return;
        }
        x += direction.dx;
        y += direction.dy;
      }
      // Isolated relays must still be reachable by keyboard.
      const step = direction.dx || direction.dy;
      for (let offset = 1; offset < this.buttons.length; offset++) {
        const index =
          (this.cursor + offset * step + this.buttons.length) %
          this.buttons.length;
        const button = this.buttons[index];
        if (!button.disabled) {
          button.focus();
          return;
        }
      }
    } else if (event.key.toLowerCase() === "q") {
      event.preventDefault();
      if (!event.repeat) this.rotate(this.cursor, -1);
    }
  }
}
