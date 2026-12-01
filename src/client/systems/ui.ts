import { Player } from "../../engine/types";
import { AlertManager } from "./alert-manager";

export class UI {
  private hpElement: HTMLElement;
  private hpBarElement: HTMLElement;
  private restingStatusElement: HTMLElement;
  private gameOverScoreElement: HTMLElement;
  private readonly alertManager: AlertManager;

  constructor() {
    this.hpElement = this.getElement("hp");
    this.hpBarElement = this.getElement("hpbar");
    this.restingStatusElement = this.getElement("resting-status");
    this.gameOverScoreElement = this.getElement("game-over-score");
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
