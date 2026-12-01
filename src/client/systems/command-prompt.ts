/** Focus-owning development command prompt with feedback, help, and history. */
import { DevelopmentCommands } from "./development-commands";
import { captureFocusOpener, restoreFocus } from "./focus-restore";
import { matchesBinding } from "./preferences";

export class CommandPrompt {
  private readonly root = document.createElement("section");
  private readonly input = document.createElement("input");
  private readonly output = document.createElement("pre");
  private readonly expand = document.createElement("button");
  private readonly history: string[] = [];
  private historyIndex = 0;
  private draft = "";
  private opener: HTMLElement | null = null;
  private busy = false;

  public constructor(
    private readonly commands: DevelopmentCommands,
    private readonly onClose: () => void,
  ) {
    this.root.className = "command-panel";
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "Development commands");

    const controls = document.createElement("div");
    controls.className = "command-panel-controls";
    this.expand.type = "button";
    this.expand.setAttribute("aria-controls", "command-panel-output");
    this.expand.onclick = () =>
      this.setExpanded(!this.root.classList.contains("expanded"));
    this.setExpanded(false);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "command-panel-close";
    close.textContent = "X";
    close.setAttribute("aria-label", "Close command panel");
    close.onclick = () => this.close();
    controls.append(this.expand, close);

    this.output.id = "command-panel-output";
    this.output.tabIndex = 0;
    this.output.setAttribute("role", "log");
    this.output.setAttribute("aria-label", "Command output");
    this.output.setAttribute("aria-live", "polite");
    this.input.setAttribute("aria-label", "Command");
    this.input.placeholder = "/help";
    this.input.autocomplete = "off";
    this.input.maxLength = 512;
    this.input.spellcheck = false;

    this.root.append(controls, this.output, this.input);
    this.root.addEventListener("transitionend", (event) => {
      if (event.target === this.root && event.propertyName === "height") {
        this.scrollOutputToEnd();
      }
    });
    document.querySelector(".game-area")!.append(this.root);
    window.addEventListener("keydown", this.onKeyDown, true);
    this.root.addEventListener("keyup", (event) => event.stopPropagation());
    this.root.addEventListener("pointerdown", (event) =>
      event.stopPropagation(),
    );
  }

  /** Open with a slash ready for typing. */
  public open(): void {
    this.opener = captureFocusOpener();
    this.root.hidden = false;
    this.input.value = "/";
    this.historyIndex = this.history.length;
    this.scrollOutputToEnd();
    this.input.focus();
  }

  /** Whether this prompt owns world input. */
  public isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Close and release focus without replaying any typed movement keys. */
  public close(): void {
    this.root.hidden = true;
    this.setExpanded(false);
    this.onClose();
    restoreFocus(this.opener);
  }

  /** Remove listeners and DOM when the game is replaced. */
  public dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown, true);
    this.root.remove();
  }

  private setExpanded(expanded: boolean): void {
    this.root.classList.toggle("expanded", expanded);
    this.expand.setAttribute("aria-expanded", String(expanded));
    this.expand.setAttribute(
      "aria-label",
      expanded ? "Restore panel size" : "Maximize panel",
    );
    this.expand.textContent = expanded ? "−" : "+";
    if (expanded) this.scrollOutputToEnd();
  }

  private scrollOutputToEnd(): void {
    this.output.scrollTop = this.output.scrollHeight;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen()) return;
    event.stopImmediatePropagation();
    if (
      event.key === "Escape" ||
      (!event.isComposing && matchesBinding(event, "gameMenu"))
    ) {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.isComposing) return;
    if (event.target === this.input && matchesBinding(event, "confirm")) {
      event.preventDefault();
      void this.submit();
    } else if (
      event.target === this.input &&
      (matchesBinding(event, "menuUp") || matchesBinding(event, "menuDown"))
    ) {
      event.preventDefault();
      if (this.historyIndex === this.history.length)
        this.draft = this.input.value;
      this.historyIndex = Math.max(
        0,
        Math.min(
          this.history.length,
          this.historyIndex + (matchesBinding(event, "menuUp") ? -1 : 1),
        ),
      );
      this.input.value = this.history[this.historyIndex] ?? this.draft;
    } else if (
      matchesBinding(event, "completeCommand") &&
      event.target === this.input &&
      /^\/[a-z]+$/i.test(this.input.value)
    ) {
      const choices = this.commands.complete(this.input.value.slice(1));
      if (choices.length === 1) {
        event.preventDefault();
        this.input.value = `/${choices[0]} `;
      }
    }
    if (event.key === "Tab" && !event.defaultPrevented) {
      const focusable = Array.from(
        this.root.querySelectorAll<HTMLElement>("input, button, [tabindex]"),
      );
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const next =
        index === -1
          ? event.shiftKey
            ? focusable.length - 1
            : 0
          : (index + (event.shiftKey ? -1 : 1) + focusable.length) %
            focusable.length;
      event.preventDefault();
      focusable[next].focus();
    }
  };

  private async submit(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const line = this.input.value;
    if (line.trim()) {
      this.history.push(line);
      if (this.history.length > 100) this.history.shift();
    }
    this.historyIndex = this.history.length;
    this.input.value = "/";
    try {
      const result = await this.commands.execute(line);
      const previous = this.output.textContent ?? "";
      const entry = `${line}\n${result}`;
      this.output.textContent = (
        previous ? `${previous}\n${entry}` : entry
      ).slice(-20000);
    } catch (error) {
      this.output.textContent += `\nCommand failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      this.busy = false;
      this.scrollOutputToEnd();
      if (this.isOpen()) this.input.focus();
    }
  }
}
