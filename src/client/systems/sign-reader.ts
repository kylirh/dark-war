import { HULLS, HULL_PRICE, HullId } from "../../engine/flight/flight-content";
import { ItemType } from "../../engine/types";
import { matchesBinding } from "./preferences";
/** Accessible reader panel for server-authoritative environmental signs. */

import { isUpgradeableWeapon } from "../../engine/content/weapon-upgrades";
import { Player, SignView } from "../../engine/types";

import {
  CRAFTING_RECIPES,
  recipeItemName,
} from "../../engine/content/crafting-recipes";
import {
  craftingIngredientCount,
  planCrafting,
} from "../../engine/systems/simulation/crafting";

export interface SignReaderHandlers {
  onClose(): void;
  onCraft(recipeId: string): void;
  onBuyHull(hull: HullId): void;
  onBoardHull(hull: HullId): void;
}

export class SignReader {
  private readonly root: HTMLDivElement;
  private readonly art: HTMLDivElement;
  private readonly title: HTMLHeadingElement;
  private readonly text: HTMLDivElement;
  private readonly craftingList: HTMLElement;
  private readonly shipyardList: HTMLElement;
  private readonly hullButtons = new Map<HullId, HTMLButtonElement>();
  private readonly upgrades: HTMLDetailsElement;
  private readonly weaponCopies: HTMLDetailsElement;
  private readonly weaponUpgrades: HTMLDetailsElement;
  private readonly hint: HTMLParagraphElement;
  private readonly recipes: {
    button: HTMLButtonElement;
    supplies: HTMLElement;
  }[];
  private lastSlots?: Player["inventorySlots"];
  private lastEquipment?: Player["equipment"];
  private lastCounts?: Player["itemCounts"];
  private readonly closeButton: HTMLButtonElement;
  private readonly onWindowKeyDown = (event: KeyboardEvent): void =>
    this.handleKeyDown(event);
  private renderedId = "";
  private handlers?: SignReaderHandlers;

  constructor() {
    this.root = document.createElement("div");
    this.root.className = "sign-reader";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-labelledby", "sign-reader-title");
    this.root.setAttribute("aria-describedby", "sign-reader-text");
    this.root.hidden = true;

    this.art = document.createElement("div");
    this.art.className = "sign-reader-art";
    this.art.setAttribute("aria-hidden", "true");

    const body = document.createElement("div");
    body.className = "sign-reader-body";

    this.title = document.createElement("h2");
    this.title.id = "sign-reader-title";
    this.title.className = "sign-reader-title";

    this.text = document.createElement("div");
    this.text.id = "sign-reader-text";
    this.text.className = "sign-reader-text";

    this.hint = document.createElement("p");
    this.hint.className = "sign-reader-hint";
    this.craftingList = document.createElement("ul");
    this.craftingList.className = "crafting-recipes";
    this.craftingList.hidden = true;
    const makeSection = (title: string): HTMLDetailsElement => {
      const section = document.createElement("details");
      section.className = "crafting-upgrades";
      section.hidden = true;
      const summary = document.createElement("summary");
      summary.textContent = title;
      const list = document.createElement("ul");
      list.className = "crafting-recipes";
      section.append(summary, list);
      return section;
    };
    this.upgrades = makeSection("Combine armor and helms");
    this.weaponCopies = makeSection("Make weapon copies");
    this.weaponUpgrades = makeSection("Combine weapons");
    this.recipes = CRAFTING_RECIPES.map((recipe) => {
      const row = document.createElement("li");
      const copy = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = recipeItemName(recipe.output);
      if (recipe.output.rarity) label.dataset.rarity = recipe.output.rarity;
      const description = document.createElement("p");
      description.textContent = recipe.description;
      const supplies = document.createElement("p");
      supplies.id = `craft-${recipe.id}-supplies`;
      supplies.className = "crafting-supplies";
      copy.append(label, description, supplies);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sign-reader-close";
      button.textContent = "Make";
      button.setAttribute(
        "aria-label",
        `Make ${recipeItemName(recipe.output)}`,
      );
      button.setAttribute("aria-describedby", supplies.id);
      button.addEventListener("click", () => this.handlers?.onCraft(recipe.id));
      row.append(copy, button);
      const combining = recipe.ingredients.some(
        ({ rarity }) => rarity !== undefined,
      );
      const section = isUpgradeableWeapon(recipe.output.type)
        ? combining
          ? this.weaponUpgrades
          : this.weaponCopies
        : combining
          ? this.upgrades
          : undefined;
      (section?.lastElementChild ?? this.craftingList).append(row);
      return { button, supplies };
    });

    this.shipyardList = document.createElement("ul");
    this.shipyardList.className = "crafting-recipes";
    this.shipyardList.hidden = true;
    for (const hull of Object.keys(HULLS) as HullId[]) {
      const definition = HULLS[hull];
      const row = document.createElement("li");
      const description = document.createElement("span");
      description.textContent = `${definition.name} · ${definition.role} · ${definition.ability}`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sign-reader-close";
      button.setAttribute("aria-label", `Buy ${definition.name}`);
      button.addEventListener("click", () => {
        if (button.dataset.owned === "true") this.handlers?.onBoardHull(hull);
        else this.handlers?.onBuyHull(hull);
      });
      row.append(description, button);
      this.shipyardList.append(row);
      this.hullButtons.set(hull, button);
    }

    this.closeButton = document.createElement("button");
    this.closeButton.type = "button";
    this.closeButton.className = "sign-reader-close";
    this.closeButton.textContent = "Close";
    this.closeButton.addEventListener("click", () => this.handlers?.onClose());

    body.append(
      this.title,
      this.text,
      this.craftingList,
      this.shipyardList,
      this.upgrades,
      this.weaponCopies,
      this.weaponUpgrades,
      this.hint,
      this.closeButton,
    );
    this.root.append(this.art, body);
    document.body.appendChild(this.root);

    // Capture before the global input listener so reading a sign owns keyboard
    // focus and cannot accidentally fire, mine, or move the player.
    window.addEventListener("keydown", this.onWindowKeyDown, true);
  }

  /** True while the reader is visible. */
  isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Show/update from the current view, or hide when the view is cleared. */
  update(
    view: SignView | undefined,
    handlers: SignReaderHandlers,
    player?: Player,
  ): void {
    this.handlers = handlers;
    if (!view) {
      this.hide();
      return;
    }

    this.root.hidden = false;
    const crafting = view.activity === "crafting" && player !== undefined;
    const shipyard = view.activity === "shipyard" && player !== undefined;
    if (shipyard) {
      for (const [hull, button] of this.hullButtons) {
        const owned = player.pilot?.hulls.includes(hull) ?? false;
        const label = owned ? "Board" : `Buy · ${HULL_PRICE}`;
        button.dataset.owned = String(owned);
        button.setAttribute(
          "aria-label",
          `${owned ? "Board" : "Buy"} ${HULLS[hull].name}`,
        );
        if (button.textContent !== label) button.textContent = label;
        button.disabled =
          !owned && (player.itemCounts[ItemType.COIN] ?? 0) < HULL_PRICE;
      }
    }
    if (view.id !== this.renderedId) {
      this.renderedId = view.id;
      this.root.dataset.mode = shipyard
        ? "shipyard"
        : crafting
          ? "crafting"
          : "sign";
      this.title.textContent = view.title;
      this.text.textContent = view.text;
      this.art.dataset.artKey = view.artKey;
      this.craftingList.hidden = !crafting;
      this.shipyardList.hidden = !shipyard;
      for (const section of [
        this.upgrades,
        this.weaponCopies,
        this.weaponUpgrades,
      ]) {
        section.hidden = !crafting;
        section.open = false;
      }
      this.hint.textContent = crafting
        ? "Select a recipe to make one batch. Press Back or Close to leave."
        : "Use Back / Cancel, Confirm, or Close to continue";
      this.lastSlots = undefined;
      this.lastCounts = undefined;
      this.closeButton.focus();
    }

    if (
      crafting &&
      (player.inventorySlots !== this.lastSlots ||
        player.itemCounts !== this.lastCounts ||
        player.equipment !== this.lastEquipment)
    ) {
      this.lastSlots = player.inventorySlots;
      this.lastCounts = player.itemCounts;
      this.lastEquipment = player.equipment;
      CRAFTING_RECIPES.forEach((recipe, index) => {
        const { button, supplies } = this.recipes[index];
        const plan = planCrafting(player, recipe);
        const ingredients = recipe.ingredients
          .map(
            (ingredient) =>
              `${recipeItemName(ingredient)} ${craftingIngredientCount(player, ingredient.type, ingredient.rarity)}/${ingredient.count}`,
          )
          .join(" · ");
        supplies.textContent =
          "error" in plan ? `${ingredients} — ${plan.error}` : ingredients;
        button.disabled = "error" in plan;
      });
    }
  }

  /** Remove global listeners and the reader DOM. */
  dispose(): void {
    window.removeEventListener("keydown", this.onWindowKeyDown, true);
    this.root.remove();
  }

  private hide(): void {
    if (this.root.hidden) return;
    const ownedFocus = this.root.contains(document.activeElement);
    this.root.hidden = true;
    this.renderedId = "";
    if (ownedFocus) document.getElementById("game")?.focus();
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.root.hidden) return;

    event.stopImmediatePropagation();
    if (
      (this.root.dataset.mode === "crafting" ||
        this.root.dataset.mode === "shipyard") &&
      !matchesBinding(event, "gameMenu")
    ) {
      // Native activation and tab order belong to the recipe buttons.
      return;
    }
    if (matchesBinding(event, "gameMenu") || matchesBinding(event, "confirm")) {
      event.preventDefault();
      if (
        matchesBinding(event, "gameMenu") ||
        document.activeElement !== this.closeButton
      ) {
        this.handlers?.onClose();
      } else {
        this.closeButton.click();
      }
    }
  }
}
