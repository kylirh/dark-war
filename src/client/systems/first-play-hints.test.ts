/**
 * Coverage for pure first-play control hint generation.
 */

import { describe, expect, it } from "vitest";
import {
  buildFirstPlayHints,
  FIRST_PLAY_HINT_IDS,
  type FirstPlayHint,
  type FirstPlayHintId,
} from "./first-play-hints";
import { DEFAULT_KEY_BINDINGS } from "./preferences";

function hintById(
  hints: readonly FirstPlayHint[],
  id: FirstPlayHintId,
): FirstPlayHint {
  const hint = hints.find((entry) => entry.id === id);
  if (!hint) {
    throw new Error(`Missing hint for id "${id}"`);
  }
  return hint;
}

describe("buildFirstPlayHints", () => {
  it("returns ordered hints with default shortcuts and mouse controls", () => {
    const hints = buildFirstPlayHints(DEFAULT_KEY_BINDINGS);

    expect(hints.map((hint) => hint.id)).toEqual([...FIRST_PLAY_HINT_IDS]);
    expect(hints).toEqual([
      {
        id: "move",
        text: "Move with W, A, S, D, or right-click to walk.",
      },
      {
        id: "pickup",
        text: "Press G to pick up items, or right-click one.",
      },
      {
        id: "talk",
        text: "Right-click to talk, or press O facing them.",
      },
      {
        id: "tool-use",
        text: "Left-click to use a tool, or press E for inventory.",
      },
      {
        id: "aim",
        text: "Move the mouse to aim at a target or tile.",
      },
      {
        id: "combat",
        text: "Left-click to attack or fire; press R to reload.",
      },
      {
        id: "rest",
        text: "Press H to rest and recover, or again to stop.",
      },
      {
        id: "cancel",
        text: "Press Escape to cancel or open the game menu.",
      },
    ]);
  });

  it("reflects remapped movement and cancel bindings", () => {
    const hints = buildFirstPlayHints({
      ...DEFAULT_KEY_BINDINGS,
      moveUp: "ArrowUp",
      moveLeft: "ArrowLeft",
      moveDown: "ArrowDown",
      moveRight: "ArrowRight",
      gameMenu: "Backspace",
    });

    expect(hintById(hints, "move").text).toBe(
      "Move with Up Arrow, Left Arrow, Down Arrow, Right Arrow, or right-click to walk.",
    );
    expect(hintById(hints, "cancel").text).toBe(
      "Press Backspace to cancel or open the game menu.",
    );
    expect(hintById(hints, "pickup").text).toBe(
      "Press G to pick up items, or right-click one.",
    );
  });

  it("formats modifier chords through keyCodeToLabel", () => {
    const hints = buildFirstPlayHints({
      ...DEFAULT_KEY_BINDINGS,
      pickup: "Mod+KeyG",
      rest: "Shift+KeyH",
      gameMenu: "Alt+Escape",
    });

    expect(hintById(hints, "pickup").text).toBe(
      "Press Ctrl / Cmd + G to pick up items, or right-click one.",
    );
    expect(hintById(hints, "rest").text).toBe(
      "Press Shift + H to rest and recover, or again to stop.",
    );
    expect(hintById(hints, "cancel").text).toBe(
      "Press Alt + Escape to cancel or open the game menu.",
    );
  });

  it("returns consistent fresh output across repeat calls", () => {
    const first = buildFirstPlayHints(DEFAULT_KEY_BINDINGS);
    const second = buildFirstPlayHints(DEFAULT_KEY_BINDINGS);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first[0]).not.toBe(second[0]);
  });

  it("does not mutate frozen input bindings", () => {
    const frozen = Object.freeze({ ...DEFAULT_KEY_BINDINGS });
    const snapshot = { ...frozen };

    const hints = buildFirstPlayHints(frozen);

    expect(hints).toHaveLength(FIRST_PLAY_HINT_IDS.length);
    expect(frozen).toEqual(snapshot);
  });
});
