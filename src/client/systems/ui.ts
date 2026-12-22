import { getWorldTime } from "../../engine/core/world-clock";
import { GameState, Player } from "../../engine/types";
import { AlertManager } from "./alert-manager";
import { clockLabel, dateLabel, phaseLabel } from "./daylight";

export class UI {
  private hpElement: HTMLElement;
  private hpBarElement: HTMLElement;
  private restingStatusElement: HTMLElement;
  private gameOverScoreElement: HTMLElement;
  private readonly clockElement: HTMLElement;
  private readonly clockPhaseElement: HTMLElement;
  private readonly clockTimeElement: HTMLElement;
  private readonly clockDateElement: HTMLElement;
  private clockKey?: string;
  private readonly alertManager: AlertManager;

  constructor() {
    this.hpElement = this.getElement("hp");
    this.hpBarElement = this.getElement("hpbar");
    this.restingStatusElement = this.getElement("resting-status");
    this.gameOverScoreElement = this.getElement("game-over-score");
    this.clockElement = this.getElement("world-clock");
    this.clockPhaseElement = this.getElement("world-clock-phase");
    this.clockTimeElement = this.getElement("world-clock-time");
    this.clockDateElement = this.getElement("world-clock-date");
    this.alertManager = new AlertManager(this.getElement("alert-overlay"));
  }

  private getElement(id: string): HTMLElement {
    const element = document.getElementById(id);
    if (!element) {
      throw new Error(`Element with id "${id}" not found`);
    }
    return element;
  }

  public updateStats(player: Player): void {
    this.hpElement.textContent = `${player.hp}/${player.hpMax}`;
    this.restingStatusElement.textContent = player.resting ? "RESTING" : "";
    this.gameOverScoreElement.textContent = `Score: ${player.score}`;

    const hpPercent = Math.max(0, Math.min(1, player.hp / player.hpMax));
    this.hpBarElement.style.setProperty("--hp-width", `${hpPercent * 100}%`);
  }

  /** Show the shared date and time. The DOM changes every ten game minutes. */
  public updateClock(state: GameState): void {
    const time = getWorldTime(state);
    const label = clockLabel(time.hour);
    const key = `${time.day} ${label}`;
    if (this.clockKey === key) return;
    this.clockKey = key;
    this.clockTimeElement.textContent = label;
    this.clockPhaseElement.textContent = phaseLabel(time.phase);
    this.clockDateElement.textContent = dateLabel(time);
    this.clockElement.dataset.phase = time.phase;
  }

  /** Show a short, transient message over the world. */
  public showAlert(message: string, durationMs?: number): void {
    this.alertManager.show(message, durationMs);
  }

  /** Clear transient alerts when starting a fresh game context. */
  public clearAlerts(): void {
    this.alertManager.clear();
  }

  /** Dispose of transient HUD elements and their timers. */
  public dispose(): void {
    this.alertManager.dispose();
  }
}
