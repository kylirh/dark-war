/**
 * Ordered first-play control hints derived from active keybindings.
 *
 * Pure and presentation-free: accepts keybindings directly without reading
 * storage or touching the DOM.
 */

import { keyCodeToLabel, type UserPreferences } from "./preferences";

export const FIRST_PLAY_HINT_IDS = [
  "move",
  "pickup",
  "talk",
  "tool-use",
  "aim",
  "combat",
  "rest",
  "cancel",
] as const;

export type FirstPlayHintId = (typeof FIRST_PLAY_HINT_IDS)[number];

export interface FirstPlayHint {
  readonly id: FirstPlayHintId;
  readonly text: string;
}

export type FirstPlayHintBindings = Readonly<UserPreferences["keyBindings"]>;

/**
 * Build the ordered list of concise first-play control hints for the given
 * keybindings.
 */
export function buildFirstPlayHints(
  keyBindings: FirstPlayHintBindings,
): FirstPlayHint[] {
  const moveKeys = [
    keyCodeToLabel(keyBindings.moveUp),
    keyCodeToLabel(keyBindings.moveLeft),
    keyCodeToLabel(keyBindings.moveDown),
    keyCodeToLabel(keyBindings.moveRight),
  ].join(", ");

  const pickupKey = keyCodeToLabel(keyBindings.pickup);
  const interactKey = keyCodeToLabel(keyBindings.interact);
  const inventoryKey = keyCodeToLabel(keyBindings.inventory);
  const reloadKey = keyCodeToLabel(keyBindings.reload);
  const restKey = keyCodeToLabel(keyBindings.rest);
  const cancelKey = keyCodeToLabel(keyBindings.gameMenu);

  return [
    {
      id: "move",
      text: `Move with ${moveKeys}, or right-click to walk.`,
    },
    {
      id: "pickup",
      text: `Press ${pickupKey} to pick up items, or right-click one.`,
    },
    {
      id: "talk",
      text: `Right-click to talk, or press ${interactKey} facing them.`,
    },
    {
      id: "tool-use",
      text: `Left-click to use a tool, or press ${inventoryKey} for inventory.`,
    },
    {
      id: "aim",
      text: "Move the mouse to aim at a target or tile.",
    },
    {
      id: "combat",
      text: `Left-click to attack or fire; press ${reloadKey} to reload.`,
    },
    {
      id: "rest",
      text: `Press ${restKey} to rest and recover, or again to stop.`,
    },
    {
      id: "cancel",
      text: `Press ${cancelKey} to cancel or open the game menu.`,
    },
  ];
}
