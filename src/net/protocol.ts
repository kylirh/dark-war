import { isPortAction } from "../engine/flight/port-services";
import { HULLS } from "../engine/flight/flight-content";
import {
  CommandData,
  EquipmentSlot,
  INVENTORY_TOTAL_SLOTS,
  ItemType,
  RARITIES,
  Rarity,
} from "../engine/types";
import { BLUEPRINTS } from "../engine/content/buildings";
import { worldAddressKey } from "../engine/core/world-space";

/**
 * Shared multiplayer protocol definitions.
 *
 * Imported by both the client (`src/net/multiplayer-client.ts`) and the
 * authoritative server (`server/multiplayer-server.ts`). Bump
 * PROTOCOL_VERSION whenever the wire format changes in a way that would
 * make an old client and new server (or vice versa) misinterpret messages.
 * The server stamps its version in the `welcome` message and clients refuse
 * to play on a mismatch rather than silently desyncing.
 *
 * `NetworkAction` lives here so the two ends cannot drift: it is the wire
 * shape the client sends and the server validates, so changing a member is
 * a wire-format change and needs a PROTOCOL_VERSION bump.
 */
export const PROTOCOL_VERSION = 35;

/** Four quarter turns, then the same four after reflection. */
export const BUILD_ROTATION_COUNT = 8;

/**
 * Plane key a client stamps on world-editing actions so the server can drop
 * edits aimed at a plane the player has already left.
 */
export function networkWorldKey(state: {
  worldSpaceId: string;
  worldPlaneId: string;
}): string {
  return worldAddressKey({
    spaceId: state.worldSpaceId,
    planeId: state.worldPlaneId,
  });
}

export type NetworkAction =
  | {
      type: "CAR";
      operation: "board" | "repair" | "reset" | "exit";
      generation: number;
    }
  | {
      type: "DRIVE";
      generation: number;
      throttle: number;
      steer: number;
      brake: boolean;
    }
  | {
      type: "FIRE";
      dx: number;
      dy: number;
      facingAngle?: number;
      targetWorldX?: number;
      targetWorldY?: number;
    }
  | {
      type: "USE_ITEM";
      dx: number;
      dy: number;
      facingAngle?: number;
      targetWorldX?: number;
      targetWorldY?: number;
    }
  | { type: "INTERACT"; dx: number; dy: number }
  | { type: "INTERACT_AT"; x: number; y: number; targetId?: string }
  | { type: "SIGN_CLOSE" }
  | Extract<CommandData, { type: "PICKUP" | "DISCARD_ITEM" }>
  | { type: "RELOAD" }
  | { type: "WAIT" }
  | { type: "DESCEND" }
  | { type: "ASCEND" }
  | { type: "HARVEST"; tileX: number; tileY: number }
  | { type: "CRAFT"; recipeId: string }
  | { type: "REMOVE_MEMORIAL"; memorialId: string }
  | Extract<CommandData, { type: "BUY_HULL" | "PORT_SERVICE" }>
  | { type: "EQUIPMENT"; slot: EquipmentSlot; inventoryIndex: number | null }
  | { type: "MINE"; tileX: number; tileY: number; worldKey: string }
  | {
      type: "PLACE_BLOCK";
      tileX: number;
      tileY: number;
      itemType: ItemType;
      worldKey: string;
    }
  | {
      type: "SHAPE_TERRAIN";
      tileX: number;
      tileY: number;
      delta: -1 | 1;
      worldKey: string;
    }
  | {
      type: "BUILD";
      tileX: number;
      tileY: number;
      blueprint: string;
      rotation: number;
      worldKey: string;
    }
  | {
      type: "DISMANTLE";
      tileX: number;
      tileY: number;
      buildingId: string;
      worldKey: string;
    }
  | { type: "SPEAK"; kind: "speech" | "thought"; text: string }
  | {
      type: "DIALOGUE_CHOICE";
      choiceId: string;
      freeText?: string;
      expectedRevision: number;
    }
  | { type: "DIALOGUE_LEAVE"; expectedRevision: number }
  | { type: "TOGGLE_GOD_MODE" };

/** Validate action fields before an untrusted payload reaches a handler. */
export function isNetworkAction(value: unknown): value is NetworkAction {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const action = value as Record<string, unknown>;
  const finite = (key: string): boolean =>
    typeof action[key] === "number" && Number.isFinite(action[key]);
  const optionalFinite = (key: string): boolean =>
    action[key] === undefined || finite(key);
  const optionalId = (key: string): boolean => {
    const id = action[key];
    return (
      id === undefined ||
      (typeof id === "string" && id.length > 0 && id.length <= 256)
    );
  };
  const requiredId = (key: string): boolean => {
    const id = action[key];
    return typeof id === "string" && id.length > 0 && id.length <= 256;
  };
  const worldTile = (): boolean =>
    Number.isSafeInteger(action.tileX) &&
    Number.isSafeInteger(action.tileY) &&
    requiredId("worldKey");
  const revision = (): boolean =>
    finite("expectedRevision") &&
    Number.isSafeInteger(action.expectedRevision) &&
    (action.expectedRevision as number) >= 0;
  const validators = {
    FIRE: (): boolean =>
      finite("dx") &&
      finite("dy") &&
      optionalFinite("facingAngle") &&
      optionalFinite("targetWorldX") &&
      optionalFinite("targetWorldY"),
    USE_ITEM: (): boolean =>
      finite("dx") &&
      finite("dy") &&
      optionalFinite("facingAngle") &&
      optionalFinite("targetWorldX") &&
      optionalFinite("targetWorldY"),
    INTERACT: (): boolean => finite("dx") && finite("dy"),
    INTERACT_AT: (): boolean =>
      Number.isSafeInteger(action.x) &&
      Number.isSafeInteger(action.y) &&
      optionalId("targetId"),
    SIGN_CLOSE: (): boolean => true,
    PICKUP: (): boolean => optionalId("itemId"),
    DISCARD_ITEM: (): boolean =>
      typeof action.inventoryIndex === "number" &&
      Number.isInteger(action.inventoryIndex) &&
      action.inventoryIndex >= 0 &&
      action.inventoryIndex < INVENTORY_TOTAL_SLOTS &&
      Object.values(ItemType).includes(action.itemType as ItemType) &&
      RARITIES.includes(action.rarity as Rarity) &&
      (action.destination === "ground" || action.destination === "trash"),
    RELOAD: (): boolean => true,
    WAIT: (): boolean => true,
    DESCEND: (): boolean => true,
    ASCEND: (): boolean => true,
    HARVEST: (): boolean =>
      Number.isSafeInteger(action.tileX) && Number.isSafeInteger(action.tileY),
    EQUIPMENT: (): boolean =>
      (action.slot === "armor" || action.slot === "helmet") &&
      (action.inventoryIndex === null ||
        (typeof action.inventoryIndex === "number" &&
          Number.isInteger(action.inventoryIndex) &&
          action.inventoryIndex >= 0 &&
          action.inventoryIndex < INVENTORY_TOTAL_SLOTS)),
    BUY_HULL: (): boolean =>
      typeof action.hull === "string" &&
      Object.prototype.hasOwnProperty.call(HULLS, action.hull),
    PORT_SERVICE: (): boolean => isPortAction(action),
    CAR: () =>
      Number.isSafeInteger(action.generation) &&
      ["board", "repair", "reset", "exit"].some(
        (op) => op === action.operation,
      ),
    DRIVE: () =>
      Number.isSafeInteger(action.generation) &&
      [-1, 0, 1].some((n) => n === action.throttle) &&
      [-1, 0, 1].some((n) => n === action.steer) &&
      typeof action.brake === "boolean",
    CRAFT: (): boolean =>
      typeof action.recipeId === "string" &&
      /^[a-z][a-z-]{0,39}$/.test(action.recipeId),
    REMOVE_MEMORIAL: (): boolean => requiredId("memorialId"),
    MINE: worldTile,
    PLACE_BLOCK: (): boolean =>
      worldTile() &&
      Object.values(ItemType).includes(action.itemType as ItemType),
    SHAPE_TERRAIN: (): boolean =>
      worldTile() && (action.delta === -1 || action.delta === 1),
    BUILD: (): boolean =>
      worldTile() &&
      BLUEPRINTS.some((blueprint) => blueprint.key === action.blueprint) &&
      Number.isSafeInteger(action.rotation) &&
      (action.rotation as number) >= 0 &&
      (action.rotation as number) < BUILD_ROTATION_COUNT,
    DISMANTLE: (): boolean => worldTile() && requiredId("buildingId"),
    SPEAK: (): boolean =>
      (action.kind === "speech" || action.kind === "thought") &&
      typeof action.text === "string",
    DIALOGUE_CHOICE: (): boolean =>
      typeof action.choiceId === "string" &&
      (action.freeText === undefined || typeof action.freeText === "string") &&
      revision(),
    DIALOGUE_LEAVE: revision,
    TOGGLE_GOD_MODE: (): boolean => true,
  } satisfies Record<NetworkAction["type"], () => boolean>;
  return (
    typeof action.type === "string" &&
    Object.prototype.hasOwnProperty.call(validators, action.type) &&
    validators[action.type as NetworkAction["type"]]()
  );
}
