/**
 * Accessible conversation panel for server-authoritative dialogue views.
 *
 * The panel owns focus and dialogue navigation while visible. It never mutates
 * game state; response and leave actions are dispatched through its handlers.
 */

import { ConversationView } from "../../engine/types";
import {
  SPRITE_COORDS,
  SPRITE_SIZE,
  spriteFrame,
  SPRITE_SHEET_PATH,
} from "../../engine/config/sprites";
import { DIALOGUE_FREE_TEXT_MAX_LENGTH } from "../../engine/content/dialogue-defs";
import {
  matchesBinding,
  KeyBindingAction,
  slotBindingLabel,
} from "./preferences";
import { TabletopPanel } from "./tabletop-panel";

export interface DialoguePanelHandlers {
  onChoice(choiceId: string, expectedRevision: number): void;
  onFreeText(text: string, expectedRevision: number): void;
  onLeave(expectedRevision: number): void;
}

/** Head and shoulders, shown at three times their drawn size. */
const PORTRAIT_CROP = 40;
const PORTRAIT_PX = PORTRAIT_CROP * 3;
/** Distance from the feet to the top of the crop. */
const PORTRAIT_RISE = 48;

export class DialoguePanel {
  private readonly root: HTMLDivElement;
  private readonly body = document.createElement("div");
  private readonly invitation = document.createElement("div");
  private readonly playButton = document.createElement("button");
  private tabletop?: TabletopPanel;
  private readonly portrait: HTMLCanvasElement;
  private readonly nameEl: HTMLDivElement;
  private readonly textEl: HTMLDivElement;
  private readonly choicesEl: HTMLDivElement;
  private readonly inputRow: HTMLFormElement;
  private readonly input: HTMLInputElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly sheet: HTMLImageElement;
  private readonly onWindowKeyDown = (event: KeyboardEvent): void =>
    this.handleKeyDown(event);
  private sheetReady = false;
  private choiceButtons: HTMLButtonElement[] = [];
  private selectedChoiceIndex = -1;
  private renderedRevision = -1;
  private renderedSpeaker = "";
  private renderedPortrait = "";
  private renderedAllowsFreeText = false;
  private renderedCanContinue = false;
  private handlers?: DialoguePanelHandlers;

  constructor() {
    this.sheet = new Image();
    this.sheet.onload = () => {
      this.sheetReady = true;
      if (this.renderedPortrait) this.drawPortrait(this.renderedPortrait);
    };
    this.sheet.src = SPRITE_SHEET_PATH;

    this.root = document.createElement("div");
    this.root.className = "dialogue-panel";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-labelledby", "dialogue-speaker");
    this.root.setAttribute("aria-describedby", "dialogue-text");
    this.root.tabIndex = -1;
    this.root.hidden = true;

    this.portrait = document.createElement("canvas");
    this.portrait.width = PORTRAIT_PX;
    this.portrait.height = PORTRAIT_PX;
    this.portrait.className = "dialogue-portrait";
    this.portrait.setAttribute("aria-hidden", "true");

    this.body.className = "dialogue-body";

    this.nameEl = document.createElement("div");
    this.nameEl.id = "dialogue-speaker";
    this.nameEl.className = "dialogue-name";
    this.textEl = document.createElement("div");
    this.textEl.id = "dialogue-text";
    this.textEl.className = "dialogue-text";
    this.choicesEl = document.createElement("div");
    this.choicesEl.className = "dialogue-choices";
    this.choicesEl.setAttribute("role", "group");
    this.choicesEl.setAttribute("aria-label", "Responses");

    this.inputRow = document.createElement("form");
    this.inputRow.className = "dialogue-input-row";
    this.inputRow.hidden = true;
    this.input = document.createElement("input");
    this.input.type = "text";
    this.input.className = "dialogue-input";
    this.input.maxLength = DIALOGUE_FREE_TEXT_MAX_LENGTH;
    this.input.autocomplete = "off";
    this.input.setAttribute("aria-label", "Your response");
    this.nextButton = document.createElement("button");
    this.nextButton.type = "submit";
    this.nextButton.className = "dialogue-input-submit";
    this.nextButton.textContent = "Next";
    this.inputRow.appendChild(this.input);
    this.inputRow.appendChild(this.nextButton);
    this.inputRow.addEventListener("submit", (event) => {
      event.preventDefault();
      if (this.renderedAllowsFreeText) {
        const response = this.input.value.trim();
        if (response.length === 0) return;
        this.handlers?.onFreeText(response, this.renderedRevision);
        this.input.value = "";
      } else if (this.renderedCanContinue) {
        this.handlers?.onChoice("__continue", this.renderedRevision);
      }
    });

    this.invitation.className = "tabletop-invitation";
    this.playButton.type = "button";
    this.playButton.className = "dialogue-input-submit";
    this.playButton.textContent = "Play";
    this.playButton.addEventListener("click", () => this.openTabletop());
    this.invitation.append(
      "“Jace made Button Trails from my spare buttons. Fancy a round?”",
      this.playButton,
    );
    this.body.append(this.nameEl, this.textEl, this.choicesEl, this.inputRow);
    this.root.append(this.portrait, this.body);
    document.body.appendChild(this.root);

    // Capture before the global game input listener so dialogue owns every key
    // while it is visible. Text-input defaults still run because we only stop
    // propagation, not the browser's default editing behavior.
    window.addEventListener("keydown", this.onWindowKeyDown, true);
  }

  /** True while the panel is visible. */
  isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Show/update from the current view, or hide when there is no session. */
  update(
    view: ConversationView | undefined,
    handlers: DialoguePanelHandlers,
  ): void {
    this.handlers = handlers;
    if (!view) {
      this.hide();
      return;
    }

    this.root.hidden = false;
    if (
      view.revision === this.renderedRevision &&
      view.speakerId === this.renderedSpeaker &&
      view.portraitKey === this.renderedPortrait
    ) {
      return;
    }

    this.closeTabletop();
    this.renderedRevision = view.revision;
    this.renderedSpeaker = view.speakerId;
    this.renderedPortrait = view.portraitKey;
    this.renderedAllowsFreeText = view.allowFreeText;
    this.renderedCanContinue = view.canContinue;
    this.selectedChoiceIndex = -1;

    this.nameEl.textContent = view.speakerName;
    this.textEl.textContent = view.text;
    this.drawPortrait(view.portraitKey);
    if (view.portraitKey === "workshop-builder")
      this.body.append(this.invitation);
    else this.invitation.remove();

    this.choiceButtons = view.choices.map((choice, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dialogue-choice";
      button.textContent = `${slotBindingLabel(index)}. ${choice.label}`;
      button.addEventListener("click", () =>
        this.handlers?.onChoice(choice.id, this.renderedRevision),
      );
      button.addEventListener("pointerenter", () => {
        this.selectedChoiceIndex = index;
      });
      return button;
    });
    this.choicesEl.replaceChildren(...this.choiceButtons);

    const showNext = view.allowFreeText || view.canContinue;
    this.inputRow.hidden = !showNext;
    this.input.hidden = !view.allowFreeText;
    if (view.allowFreeText) {
      this.input.placeholder = view.freeTextPrompt ?? "Type a reply…";
      this.input.value = "";
      this.input.focus();
    } else if (this.choiceButtons.length > 0) {
      this.focusChoice(0);
    } else if (view.canContinue) {
      this.nextButton.focus();
    } else {
      this.root.focus();
    }
  }

  /** Remove global listeners and the panel DOM. */
  dispose(): void {
    this.hide();
    this.sheet.onload = null;
    window.removeEventListener("keydown", this.onWindowKeyDown, true);
    this.root.remove();
  }

  private openTabletop(): void {
    if (this.tabletop || this.root.hidden || !this.invitation.isConnected)
      return;
    this.tabletop = new TabletopPanel(this.renderedRevision, () => {
      this.closeTabletop();
      this.playButton.focus();
    });
    // Keep the original controls, including any unsent reply, intact.
    this.root.replaceChildren(this.tabletop.root);
    this.root.setAttribute("aria-labelledby", "tabletop-title");
    this.root.setAttribute("aria-describedby", "tabletop-rules");
    this.root.scrollTop = 0;
    this.tabletop.focus();
  }

  private closeTabletop(): void {
    if (!this.tabletop) return;
    this.tabletop = undefined;
    this.root.replaceChildren(this.portrait, this.body);
    this.root.setAttribute("aria-labelledby", "dialogue-speaker");
    this.root.setAttribute("aria-describedby", "dialogue-text");
  }

  private hide(): void {
    if (this.root.hidden) return;
    const ownedFocus = this.root.contains(document.activeElement);
    this.root.hidden = true;
    this.closeTabletop();
    this.renderedRevision = -1;
    this.renderedSpeaker = "";
    this.renderedPortrait = "";
    this.renderedAllowsFreeText = false;
    this.renderedCanContinue = false;
    this.choiceButtons = [];
    this.selectedChoiceIndex = -1;
    if (ownedFocus) {
      document.getElementById("game")?.focus();
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.root.hidden) return;

    event.stopImmediatePropagation();
    if (this.tabletop) {
      this.tabletop.handleKeyDown(event);
      return;
    }
    if (matchesBinding(event, "gameMenu")) {
      event.preventDefault();
      if (!event.repeat) this.handlers?.onLeave(this.renderedRevision);
      return;
    }

    if (event.target === this.input) {
      if (matchesBinding(event, "confirm")) {
        event.preventDefault();
        this.nextButton.click();
      } else if (event.key === "Enter") event.preventDefault();
      return;
    }

    const previous =
      matchesBinding(event, "menuUp") || matchesBinding(event, "menuLeft");
    const next =
      matchesBinding(event, "menuDown") || matchesBinding(event, "menuRight");
    if ((previous || next) && this.choiceButtons.length > 0) {
      event.preventDefault();
      const delta = previous ? -1 : 1;
      const start = this.selectedChoiceIndex < 0 ? 0 : this.selectedChoiceIndex;
      this.focusChoice(
        (start + delta + this.choiceButtons.length) % this.choiceButtons.length,
      );
      return;
    }

    const choiceIndex = Array.from({ length: 9 }, (_, index) => index).find(
      (index) => matchesBinding(event, `slot${index + 1}` as KeyBindingAction),
    );
    if (choiceIndex !== undefined) {
      const index = choiceIndex;
      const button = this.choiceButtons[index];
      if (button) {
        event.preventDefault();
        button.click();
      }
      return;
    }

    if (matchesBinding(event, "confirm")) {
      const active = document.activeElement;
      if (active instanceof HTMLButtonElement && this.root.contains(active)) {
        event.preventDefault();
        if (active !== this.playButton || !event.repeat) active.click();
      } else if (this.choiceButtons.length > 0) {
        event.preventDefault();
        this.choiceButtons[Math.max(0, this.selectedChoiceIndex)].click();
      } else if (!this.inputRow.hidden) {
        event.preventDefault();
        this.nextButton.click();
      }
    }
  }

  private focusChoice(index: number): void {
    this.selectedChoiceIndex = index;
    this.choiceButtons[index]?.focus();
  }

  private drawPortrait(portraitKey: string): void {
    const context = this.portrait.getContext("2d");
    if (!context) return;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, PORTRAIT_PX, PORTRAIT_PX);
    const coord = SPRITE_COORDS[portraitKey];
    if (this.sheetReady && coord) {
      const frame = spriteFrame(portraitKey);
      context.drawImage(
        this.sheet,
        coord.x * SPRITE_SIZE + (frame.renderWidth - PORTRAIT_CROP) / 2,
        coord.y * SPRITE_SIZE + frame.renderHeight - PORTRAIT_RISE,
        PORTRAIT_CROP,
        PORTRAIT_CROP,
        0,
        0,
        PORTRAIT_PX,
        PORTRAIT_PX,
      );
    }
  }
}
