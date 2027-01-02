/**
 * Coverage for controls guide rendering and refresh in the game menu.
 */

import { describe, expect, it } from "vitest";
import { buildFirstPlayHints, FIRST_PLAY_HINT_IDS } from "./first-play-hints";
import {
  renderControlsGuideHints,
  type ControlsGuideDocumentLike,
  type ControlsGuideItemLike,
  type ControlsGuideListLike,
} from "./game-menu";
import { DEFAULT_KEY_BINDINGS } from "./preferences";

interface FakeListItem extends ControlsGuideItemLike {
  readonly tagName: "li";
  readonly attributes: Record<string, string>;
  innerHtmlWrites: number;
  focusCalls: number;
  set innerHTML(_value: string);
  focus(): void;
}

interface FakeListElement extends ControlsGuideListLike<FakeListItem> {
  children: FakeListItem[];
  replaceCalls: number;
  focusCalls: number;
  focus(): void;
}

function createFakeDom(): {
  doc: ControlsGuideDocumentLike<FakeListItem>;
  list: FakeListElement;
} {
  const doc: ControlsGuideDocumentLike<FakeListItem> = {
    createElement(tagName: "li"): FakeListItem {
      const attributes: Record<string, string> = {};
      const item: FakeListItem = {
        tagName,
        attributes,
        textContent: null,
        innerHtmlWrites: 0,
        focusCalls: 0,
        setAttribute(name: string, value: string): void {
          attributes[name] = value;
        },
        set innerHTML(_value: string) {
          item.innerHtmlWrites += 1;
        },
        focus(): void {
          item.focusCalls += 1;
        },
      };
      return item;
    },
  };

  const list: FakeListElement = {
    children: [],
    replaceCalls: 0,
    focusCalls: 0,
    replaceChildren(...nodes: FakeListItem[]): void {
      this.replaceCalls += 1;
      this.children = [...nodes];
    },
    focus(): void {
      this.focusCalls += 1;
    },
  };

  return { doc, list };
}

describe("renderControlsGuideHints", () => {
  it("renders all eight first-play hints in order via textContent", () => {
    const { doc, list } = createFakeDom();

    renderControlsGuideHints(list, DEFAULT_KEY_BINDINGS, doc);

    const expected = buildFirstPlayHints(DEFAULT_KEY_BINDINGS);
    expect(list.children).toHaveLength(FIRST_PLAY_HINT_IDS.length);
    expect(list.children.map((item) => item.tagName)).toEqual(
      Array(FIRST_PLAY_HINT_IDS.length).fill("li"),
    );
    expect(
      list.children.map((item) => item.attributes["data-controls-guide-hint"]),
    ).toEqual([...FIRST_PLAY_HINT_IDS]);
    expect(list.children.map((item) => item.textContent)).toEqual(
      expected.map((hint) => hint.text),
    );
    expect(list.children.every((item) => item.innerHtmlWrites === 0)).toBe(
      true,
    );
    expect(list.focusCalls).toBe(0);
    expect(list.children.every((item) => item.focusCalls === 0)).toBe(true);
  });

  it("updates rendered binding labels after remapping keys", () => {
    const { doc, list } = createFakeDom();
    renderControlsGuideHints(list, DEFAULT_KEY_BINDINGS, doc);

    const remapped = {
      ...DEFAULT_KEY_BINDINGS,
      moveUp: "ArrowUp",
      moveLeft: "ArrowLeft",
      moveDown: "ArrowDown",
      moveRight: "ArrowRight",
      pickup: "KeyP",
      interact: "KeyF",
      inventory: "Tab",
      reload: "KeyX",
      rest: "Shift+KeyR",
      gameMenu: "Backspace",
    };

    renderControlsGuideHints(list, remapped, doc);

    expect(list.children).toHaveLength(FIRST_PLAY_HINT_IDS.length);
    expect(list.children.map((item) => item.textContent)).toEqual([
      "Move with Up Arrow, Left Arrow, Down Arrow, Right Arrow, or right-click to walk.",
      "Press P to pick up items, or right-click one.",
      "Right-click to talk, or press F facing them.",
      "Left-click to use a tool, or press Tab for inventory.",
      "Move the mouse to aim at a target or tile.",
      "Left-click to attack or fire; press X to reload.",
      "Press Shift + R to rest and recover, or again to stop.",
      "Press Backspace to cancel or open the game menu.",
    ]);
  });

  it("refreshes repeatedly without duplicating items or moving focus", () => {
    const { doc, list } = createFakeDom();
    const remapped = {
      ...DEFAULT_KEY_BINDINGS,
      pickup: "Mod+KeyG",
      gameMenu: "Backspace",
    };

    renderControlsGuideHints(list, DEFAULT_KEY_BINDINGS, doc);
    renderControlsGuideHints(list, remapped, doc);
    renderControlsGuideHints(list, DEFAULT_KEY_BINDINGS, doc);
    renderControlsGuideHints(list, DEFAULT_KEY_BINDINGS, doc);

    const expectedDefaults = buildFirstPlayHints(DEFAULT_KEY_BINDINGS).map(
      (hint) => hint.text,
    );
    expect(list.replaceCalls).toBe(4);
    expect(list.children).toHaveLength(FIRST_PLAY_HINT_IDS.length);
    expect(list.children.map((item) => item.textContent)).toEqual(
      expectedDefaults,
    );
    expect(list.focusCalls).toBe(0);
    expect(list.children.every((item) => item.focusCalls === 0)).toBe(true);
  });
});
