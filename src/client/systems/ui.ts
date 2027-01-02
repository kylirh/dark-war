/** Gameplay HUD, status indicators and transient messages. */
import { getWorldTime } from "../../engine/core/world-clock";
import { GameState, Player } from "../../engine/types";
import { isCriticalHealth } from "../../engine/utils/critical-health";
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
  private hpText?: string;
  private restingText?: string;
  private scoreText?: string;
  private hpWidth?: string;
  private readonly criticalHealthElement: HTMLElement;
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
    this.criticalHealthElement = this.getElement("critical-health");
    this.alertManager = new AlertManager(this.getElement("alert-overlay"));
  }

  private getElement(id: string): HTMLElement {
    const element = document.getElementById(id);
    if (!element) {
      throw new Error(`Element with id "${id}" not found`);
    }
    return element;
  }

  /** Skip repeated writes, which a live region would announce again. */
  private showCriticalHealth(critical: boolean): void {
    const message = critical ? "Critical health" : "";
    if (this.criticalHealthElement.textContent !== message)
      this.criticalHealthElement.textContent = message;
  }

  /** Remove the warning while the player's own health is not in play. */
  public clearCriticalHealth(): void {
    this.showCriticalHealth(false);
  }

  /** Refresh health, rest and score, announcing only changes in critical status. */
  public updateStats(player: Player): void {
    const hpText = `${player.hp}/${player.hpMax}`;
    if (this.hpText !== hpText) {
      this.hpText = hpText;
      this.hpElement.textContent = hpText;
    }
    const restingText = player.resting ? "RESTING" : "";
    if (this.restingText !== restingText) {
      this.restingText = restingText;
      this.restingStatusElement.textContent = restingText;
    }
    const scoreText = `Score: ${player.score}`;
    if (this.scoreText !== scoreText) {
      this.scoreText = scoreText;
      this.gameOverScoreElement.textContent = scoreText;
    }

    const hpPercent =
      player.hpMax > 0 ? Math.max(0, Math.min(1, player.hp / player.hpMax)) : 0;
    this.showCriticalHealth(isCriticalHealth(player.hp, player.hpMax));
    const hpWidth = `${hpPercent * 100}%`;
    if (this.hpWidth !== hpWidth) {
      this.hpWidth = hpWidth;
      this.hpBarElement.style.setProperty("--hp-width", hpWidth);
    }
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
    this.clearCriticalHealth();
    this.alertManager.clear();
  }

  /** Dispose of transient HUD elements and their timers. */
  public dispose(): void {
    this.clearCriticalHealth();
    this.alertManager.dispose();
  }
}
