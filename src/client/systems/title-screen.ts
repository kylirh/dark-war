/**
 * Animated title screen shown before the main menu.
 */

import { Sound } from "./sound";
import { isTouchDevice } from "./touch-device";

const TITLE_IMAGES = [
  "assets/img/title-1.webp",
  "assets/img/title-2.webp",
  "assets/img/title-3.webp",
  "assets/img/title-4.webp",
  "assets/img/title-5.webp",
  "assets/img/title-6.webp",
  "assets/img/title-7.webp",
] as const;

export class TitleScreen {
  private overlay: HTMLElement;
  private onDismiss: () => void;
  private introAudio: HTMLAudioElement | null = null;
  private dismissed = false;
  private completed = false;
  private dismissHandler?: () => void;

  constructor(onDismiss: () => void) {
    this.onDismiss = onDismiss;
    this.overlay = this.createOverlay();
    document.body.appendChild(this.overlay);
    this.playIntroSound();

    // Dismiss on any key or click after a short grace period
    setTimeout(() => this.setupDismiss(), 800);
  }

  private createOverlay(): HTMLElement {
    const image = TITLE_IMAGES[Math.floor(Math.random() * TITLE_IMAGES.length)];
    const el = document.createElement("div");
    el.className = "title-screen";
    el.innerHTML = `
      <div class="title-image-frame">
        <img src="${image}" class="title-image" alt="Dark War" />
        <div class="press-any-key">${isTouchDevice() ? "Tap to begin" : "Press any key to begin"}</div>
      </div>
    `;
    return el;
  }

  private playIntroSound(): void {
    this.introAudio = new Audio("assets/sounds/intro.ogg");
    this.introAudio.volume = Sound.getVolume();
    this.introAudio.play().catch(() => {});
  }

  private setupDismiss(): void {
    this.dismissHandler = () => this.dismiss();
    document.addEventListener("keydown", this.dismissHandler, { once: true });
    // Safari on iPhone sends no click to the document for a tap on a picture,
    // only to an element that listens itself. The overlay covers everything.
    this.overlay.addEventListener("click", this.dismissHandler, {
      once: true,
    });
  }

  public dismiss(): void {
    if (this.dismissed) return;
    this.dismissed = true;
    if (this.dismissHandler) {
      document.removeEventListener("keydown", this.dismissHandler);
      this.overlay.removeEventListener("click", this.dismissHandler);
      this.dismissHandler = undefined;
    }

    if (this.introAudio) {
      this.introAudio.pause();
      this.introAudio.src = "";
      this.introAudio = null;
    }

    const finish = (): void => {
      if (this.completed) return;
      this.completed = true;
      this.overlay.remove();
      document.documentElement.classList.remove("title-screen-active");
      document.body.classList.remove("title-screen-active");
      this.onDismiss();
    };

    this.overlay.classList.add("fade-out");
    this.overlay.addEventListener("transitionend", finish, { once: true });
    window.setTimeout(finish, 1000);
  }
}
