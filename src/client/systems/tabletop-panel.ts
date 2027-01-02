/** A single visitor's Button Trails board, mounted inside Marda's dialogue. */
import { loadPreferences, matchesBinding } from "./preferences";
import {
  BOARD_SIZE,
  neighbor,
  playTabletopTurn,
  startTabletopGame,
  TabletopGame,
} from "./tabletop-game";

function locationLabel(index: number): string {
  return `row ${Math.floor(index / BOARD_SIZE) + 1}, column ${(index % BOARD_SIZE) + 1}`;
}

export class TabletopPanel {
  readonly root = document.createElement("div");
  private readonly status = document.createElement("p");
  private readonly restart = document.createElement("button");
  private readonly leave = document.createElement("button");
  private readonly cells: HTMLButtonElement[];
  private cursor = 0;
  private game: TabletopGame;

  constructor(seed: number, onLeave: () => void) {
    this.game = startTabletopGame(seed);
    this.root.className = "tabletop-panel";
    const guide = document.createElement("div");
    guide.innerHTML = `
      <h2 id="tabletop-title">Button Trails</h2>
      <p>“For Nan, who always left a trail of buttons back to her sewing tin.” — Jace</p>
      <div id="tabletop-rules">
        <strong>● You · Left to right</strong>
        <strong>■ Marda · Top to bottom</strong>
        Take turns claiming one + tile. Connect your edges first to win.
        Paths can bend, but never diagonally. A full board with no path is a draw.
      </div>
      <p class="tabletop-keys">Tap a tile or use arrows and Enter. Tab for controls. Esc to leave.</p>
    `;

    const board = document.createElement("div");
    board.className = "tabletop-board";
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "Button Trails, 5 rows by 5 columns");
    board.setAttribute("aria-describedby", "tabletop-rules");
    this.cells = this.game.tiles.map((_, index) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.tabIndex = index === this.cursor ? 0 : -1;
      cell.addEventListener("click", () => {
        this.focus(index);
        const next = playTabletopTurn(this.game, index);
        if (next === this.game) return;
        this.game = next;
        this.render();
      });
      board.append(cell);
      return cell;
    });

    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-atomic", "true");
    const actions = document.createElement("div");
    actions.className = "tabletop-actions";
    this.restart.type = this.leave.type = "button";
    this.restart.className = this.leave.className = "dialogue-input-submit";
    this.restart.textContent = "Restart";
    this.restart.addEventListener("click", () => {
      this.game = startTabletopGame(seed);
      this.render();
      this.focus(0);
    });
    this.leave.textContent = "Leave";
    this.leave.addEventListener("click", onLeave);
    actions.append(this.restart, this.leave);
    this.root.append(guide, board, this.status, actions);
    this.render();
  }

  /** Keep one tab stop for the board, including claimed tiles for inspection. */
  focus(index: number = this.cursor): void {
    this.cells[this.cursor].tabIndex = -1;
    this.cursor = index;
    this.cells[index].tabIndex = 0;
    this.cells[index].focus();
  }

  /** Dialogue has captured this key. Keep navigation inside the match. */
  handleKeyDown(event: KeyboardEvent): void {
    const prefs = loadPreferences();
    const active = document.activeElement;
    if (event.key === "Escape" || matchesBinding(event, "gameMenu", prefs)) {
      event.preventDefault();
      if (!event.repeat) this.leave.click();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const stops = [this.cells[this.cursor], this.restart, this.leave];
      const i = stops.findIndex((button) => button === active);
      const delta = event.shiftKey ? -1 : 1;
      stops[(i + delta + stops.length) % stops.length].focus();
      return;
    }
    if (
      event.key === "Enter" ||
      event.key === " " ||
      matchesBinding(event, "confirm", prefs)
    ) {
      event.preventDefault();
      if (
        !event.repeat &&
        active instanceof HTMLButtonElement &&
        this.root.contains(active)
      ) {
        active.click();
      }
      return;
    }
    if (active !== this.cells[this.cursor]) return;
    let step: number;
    if (matchesBinding(event, "menuLeft", prefs)) step = -1;
    else if (matchesBinding(event, "menuRight", prefs)) step = 1;
    else if (matchesBinding(event, "menuUp", prefs)) step = -BOARD_SIZE;
    else if (matchesBinding(event, "menuDown", prefs)) step = BOARD_SIZE;
    else return;
    event.preventDefault();
    const next = neighbor(this.cursor, step);
    if (next !== undefined) this.focus(next);
  }

  private render(): void {
    const { tiles, result, lastReply } = this.game;
    this.cells.forEach((cell, index) => {
      const side = tiles[index];
      const legal = !result && !side;
      const last = index === lastReply;
      cell.setAttribute("aria-disabled", String(!legal));
      const label =
        side === "you"
          ? "yours"
          : side
            ? "Marda’s"
            : legal
              ? "available"
              : "empty";
      cell.setAttribute(
        "aria-label",
        `${locationLabel(index)}, ${label}${last ? ", last move" : ""}`,
      );
      cell.dataset.side = side ?? "empty";
      cell.toggleAttribute("data-last", last);
      cell.toggleAttribute(
        "data-right",
        !!side && neighbor(index, 1) !== undefined && tiles[index + 1] === side,
      );
      cell.toggleAttribute(
        "data-down",
        !!side && tiles[index + BOARD_SIZE] === side,
      );
      cell.textContent = legal ? "+" : "";
      if (side) cell.append(document.createElement("span"));
    });
    const message =
      result === "you"
        ? "You win!"
        : result === "marda"
          ? "Marda wins!"
          : result === "draw"
            ? "Draw!"
            : "Your turn.";
    this.status.textContent =
      lastReply === null
        ? `${message} Pick any + tile.`
        : `${message} Marda played ${locationLabel(lastReply)}.`;
  }
}
