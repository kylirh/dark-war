/** Gameplay HUD, status indicators and transient messages. */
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
  private readonly warning = document.createElement("div");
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
    const alerts = this.getElement("alert-overlay");
    this.alertManager = new AlertManager(alerts);
    // Keep the live region mounted outside the optional health display.
    this.warning.setAttribute("role", "status");
    this.warning.style.cssText = [
      "position:absolute",
      "right:8px",
      "top:50%",
      "transform:translateY(-50%)",
      "z-index:50",
      "pointer-events:none",
      "background:#173743",
      "color:#fff4d6",
      "border-right:4px solid #ff806d",
      "font:bold 13px/1.4 monospace",
    ].join(";");
    alerts.insertAdjacentElement("beforebegin", this.warning);
  }

  private getElement(id: string): HTMLElement {
    const element = document.getElementById(id);
    if (!element) {
      throw new Error(`Element with id "${id}" not found`);
    }
    return element;
  }

  private showCriticalHealth(critical: boolean): void {
    const message = critical ? "⚠ Critical health" : "";
    if (this.warning.textContent === message) return;
    this.warning.style.padding = critical ? "4px 8px" : "0";
    this.warning.textContent = message;
  }

  /** Refresh health, rest and score, announcing only changes in critical status. */
  public updateStats(player: Player): void {
    this.hpElement.textContent = `${player.hp}/${player.hpMax}`;
    this.restingStatusElement.textContent = player.resting ? "RESTING" : "";
    this.gameOverScoreElement.textContent = `Score: ${player.score}`;

    const hpPercent =
      player.hpMax > 0 ? Math.max(0, Math.min(1, player.hp / player.hpMax)) : 0;
    this.showCriticalHealth(hpPercent > 0 && hpPercent <= 0.25);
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
    this.showCriticalHealth(false);
    this.alertManager.clear();
  }

  /** Dispose of transient HUD elements and their timers. */
  public dispose(): void {
    this.warning.remove();
    this.alertManager.dispose();
  }
}
