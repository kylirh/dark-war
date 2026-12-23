/** Runtime action validation at the client/server boundary. */
import { describe, expect, it } from "vitest";
import { ItemType } from "../engine/types";
import { isNetworkAction, NetworkAction, networkWorldKey } from "./protocol";

const W = networkWorldKey({ worldSpaceId: "outside", worldPlaneId: "surface" });
const build = {
  type: "BUILD",
  tileX: 4,
  tileY: 5,
  blueprint: "shed",
  rotation: 0,
  worldKey: W,
};

describe("network action validation", () => {
  it("keys world edits by the engine world address", () => {
    expect(W).toBe("outside/surface");
  });

  it.each([
    { type: "FIRE", dx: 1, dy: 0 },
    { type: "USE_ITEM", dx: 0, dy: 1, targetWorldX: 32 },
    { type: "INTERACT", dx: 1, dy: 0 },
    { type: "SIGN_CLOSE" },
    { type: "PICKUP" },
    { type: "RELOAD" },
    { type: "WAIT" },
    { type: "DESCEND" },
    { type: "ASCEND" },
    { type: "HARVEST", tileX: 2, tileY: 3 },
    { type: "CRAFT", recipeId: "garden-chowder" },
    { type: "REMOVE_MEMORIAL", memorialId: "memorial:p1:9" },
    { type: "HARVEST", tileX: -4, tileY: 0 },
    { type: "SHAPE_TERRAIN", tileX: 2, tileY: 3, delta: -1, worldKey: W },
    { type: "MINE", tileX: 2, tileY: 3, worldKey: W },
    {
      type: "PLACE_BLOCK",
      tileX: 2,
      tileY: 3,
      itemType: ItemType.WALL_BLOCK,
      worldKey: W,
    },
    ...["shed", "tower", "cedar"].flatMap((blueprint) =>
      [0, 7].map(
        (rotation): NetworkAction => ({
          type: "BUILD",
          tileX: 4,
          tileY: 5,
          blueprint,
          rotation,
          worldKey: W,
        }),
      ),
    ),
    { type: "DISMANTLE", tileX: 4, tileY: 5, buildingId: "b-1", worldKey: W },
    { type: "SPEAK", kind: "speech", text: "Hello!" },
    { type: "DIALOGUE_CHOICE", choiceId: "hello", expectedRevision: 0 },
    { type: "DIALOGUE_LEAVE", expectedRevision: 1 },
    { type: "TOGGLE_GOD_MODE" },
  ] satisfies NetworkAction[])("accepts valid $type", (action) => {
    expect(isNetworkAction(action)).toBe(true);
  });

  it.each([
    null,
    undefined,
    [],
    "FIRE",
    {},
    { type: "constructor" },
    { type: "__proto__" },
    { type: "FIRE" },
    { type: "CRAFT" },
    { type: "REMOVE_MEMORIAL" },
    { type: "REMOVE_MEMORIAL", memorialId: "m".repeat(257) },
    { type: "CRAFT", recipeId: "r".repeat(41) },
    { type: "FIRE", dx: NaN, dy: 0 },
    { type: "USE_ITEM", dx: 1, dy: 0, targetWorldX: Infinity },
    { type: "INTERACT", dx: "1", dy: 0 },
    { type: "HARVEST" },
    { type: "HARVEST", tileX: 2 },
    { type: "HARVEST", tileX: 2.5, tileY: 3 },
    { type: "HARVEST", tileX: 2, tileY: NaN },
    { type: "HARVEST", tileX: "2", tileY: 3 },
    { type: "HARVEST", tileX: 2, tileY: Number.MAX_SAFE_INTEGER + 2 },
    { type: "SHAPE_TERRAIN", tileX: 0.5, tileY: 1, delta: 1, worldKey: W },
    { type: "SHAPE_TERRAIN", tileX: 0, tileY: 1, delta: 2, worldKey: W },
    { type: "SHAPE_TERRAIN", tileX: 0, tileY: 1, delta: 1 },
    { type: "MINE", tileX: 2, tileY: 3 },
    { type: "MINE", tileX: 2, tileY: 3, worldKey: "" },
    { type: "MINE", tileX: 2, tileY: 3, worldKey: "w".repeat(257) },
    { type: "MINE", tileX: "2", tileY: 3, worldKey: W },
    { type: "PLACE_BLOCK", tileX: 2, tileY: 3, worldKey: W },
    {
      type: "PLACE_BLOCK",
      tileX: 2,
      tileY: 3,
      itemType: "diamond",
      worldKey: W,
    },
    { ...build, blueprint: "castle" },
    { ...build, blueprint: "constructor" },
    { ...build, blueprint: undefined },
    { ...build, rotation: 8 },
    { ...build, rotation: -1 },
    { ...build, rotation: 1.5 },
    { ...build, rotation: "1" },
    { ...build, tileY: Infinity },
    { ...build, worldKey: 7 },
    { type: "DISMANTLE", tileX: 4, tileY: 5, worldKey: W },
    { type: "DISMANTLE", tileX: 4, tileY: 5, buildingId: "", worldKey: W },
    { type: "DISMANTLE", tileX: 4, tileY: 5, buildingId: 3, worldKey: W },
    { type: "SPEAK", kind: "speech", text: {} },
    { type: "DIALOGUE_CHOICE", choiceId: "hello", expectedRevision: -1 },
    { type: "DIALOGUE_LEAVE", expectedRevision: "1" },
  ])("rejects malformed payload %j", (action) => {
    expect(isNetworkAction(action)).toBe(false);
  });
});
