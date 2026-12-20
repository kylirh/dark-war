/**
 * Compact Matter Manipulator palette docked to the left edge of the game area.
 *
 * Shows the tool mode (mine / build / dismantle), every blueprint with its
 * footprint and material cost, the current rotation, and a status line that
 * explains why the hovered placement is blocked. The DOM is rebuilt only when
 * the derived view changes, so calling {@link BuildPalette.update} every frame
 * is cheap.
 */
import {
  BuildPaletteView,
  MANIPULATOR_MODES,
  ManipulatorMode,
} from "./construction-tool";

export interface BuildPaletteHandlers {
  onSelectMode: (mode: ManipulatorMode) => void;
  onSelectBlueprint: (key: string) => void;
}

const MODE_LABELS: Record<ManipulatorMode, string> = {
  mine: "Mine",
  build: "Build",
  dismantle: "Dismantle",
};

/** Floating DOM palette; hidden whenever the manipulator is stowed. */
export class BuildPalette {
  private readonly root: HTMLElement;
  private signature = "";

  public constructor(private readonly handlers: BuildPaletteHandlers) {
    this.root = document.createElement("div");
    this.root.id = "build-palette";
    this.root.className = "build-palette";
    this.root.hidden = true;
    this.root.setAttribute("role", "toolbar");
    this.root.setAttribute("aria-label", "Matter Manipulator");
    // Clicks on the palette must never reach the canvas (mine/fire/build).
    this.root.addEventListener("mousedown", (event) => event.stopPropagation());
    this.root.addEventListener("contextmenu", (event) =>
      event.preventDefault(),
    );
    this.root.addEventListener("wheel", (event) => event.stopPropagation(), {
      passive: true,
    });
    this.root.addEventListener("click", this.onClick);
    const gameArea = document.querySelector(".game-area");
    (gameArea ?? document.body).appendChild(this.root);
  }

  /** Show `view`, or hide the palette when `view` is null. */
  public update(view: BuildPaletteView | null): void {
    if (!view) {
      if (!this.root.hidden) {
        this.root.hidden = true;
        this.signature = "";
      }
      return;
    }
    const signature = JSON.stringify(view);
    if (!this.root.hidden && signature === this.signature) return;
    this.signature = signature;
    this.root.hidden = false;
    this.root.dataset.mode = view.mode;
    this.root.replaceChildren(
      this.renderHeader(view),
      this.renderModes(view),
      this.renderBlueprints(view),
      this.renderStatus(view),
    );
  }

  public dispose(): void {
    this.root.removeEventListener("click", this.onClick);
    this.root.remove();
  }

  private readonly onClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      "[data-mode-button], [data-blueprint]",
    );
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    const mode = target.dataset.modeButton as ManipulatorMode | undefined;
    if (mode) this.handlers.onSelectMode(mode);
    const blueprint = target.dataset.blueprint;
    if (blueprint) this.handlers.onSelectBlueprint(blueprint);
  };

  private renderHeader(view: BuildPaletteView): HTMLElement {
    const header = element("div", "build-palette-header");
    header.append(
      element("span", "build-palette-title", "Matter Manipulator"),
      element("kbd", "build-palette-key", view.keys.mode),
    );
    return header;
  }

  private renderModes(view: BuildPaletteView): HTMLElement {
    const modes = element("div", "build-palette-modes");
    for (const mode of MANIPULATOR_MODES) {
      const button = element("button", "build-palette-mode", MODE_LABELS[mode]);
      button.setAttribute("type", "button");
      button.dataset.modeButton = mode;
      button.setAttribute("aria-pressed", String(view.mode === mode));
      if (view.mode === mode) button.classList.add("active");
      if (mode === "build" && view.rows.length === 0) {
        button.setAttribute("disabled", "");
      }
      modes.appendChild(button);
    }
    return modes;
  }

  private renderBlueprints(view: BuildPaletteView): HTMLElement {
    const list = element("div", "build-palette-list");
    list.setAttribute("role", "listbox");
    list.classList.toggle("dimmed", view.mode !== "build");
    for (const row of view.rows) {
      const item = element("button", "build-palette-row");
      item.setAttribute("type", "button");
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(row.selected));
      item.dataset.blueprint = row.key;
      if (row.selected) item.classList.add("selected");
      if (!row.affordable) item.classList.add("unaffordable");
      item.title = `${row.name} — ${row.width}×${row.height}, costs ${row.count} ${row.materialName} (you have ${row.have})`;

      const name = element("span", "build-palette-name", row.name);
      const size = element(
        "span",
        "build-palette-size",
        `${row.width}×${row.height}`,
      );
      const cost = element(
        "span",
        "build-palette-cost",
        `${row.have}/${row.count} ${row.materialName}`,
      );
      item.append(name, size, cost);
      list.appendChild(item);
    }
    if (view.rows.length === 0) {
      list.appendChild(
        element("div", "build-palette-empty", "No blueprints known yet."),
      );
    }
    return list;
  }

  private renderStatus(view: BuildPaletteView): HTMLElement {
    const footer = element("div", "build-palette-footer");
    if (view.mode === "build") {
      const rotation = element("div", "build-palette-rotation");
      rotation.append(
        element("span", "", `Facing ${view.rotation}`),
        element("kbd", "build-palette-key", view.keys.rotate),
      );
      const cycle = element(
        "div",
        "build-palette-cycle",
        `${view.keys.previous} / ${view.keys.next} or wheel: blueprint`,
      );
      footer.append(rotation, cycle);
    } else if (view.mode === "dismantle") {
      footer.appendChild(
        element(
          "div",
          "build-palette-refund",
          "Dismantling refunds every material.",
        ),
      );
    }
    const status = element(
      "div",
      `build-palette-status ${view.statusKind}`,
      view.status,
    );
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    footer.appendChild(status);
    return footer;
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
