/** Cover Matter Manipulator mode, blueprint, rotation, and palette derivation. */
import { describe, expect, it } from "vitest";
import { ItemType } from "../../engine/types";
import {
  BlueprintOption,
  BuildPaletteInputs,
  ConstructionTool,
  buildPaletteView,
  rotationLabel,
} from "./construction-tool";

const BLUEPRINTS: BlueprintOption[] = [
  {
    key: "shed",
    name: "Garden Shed",
    material: ItemType.BUILDING_BLOCK,
    count: 4,
    rotations: [0, 1, 2, 3, 4, 5, 6, 7],
  },
  {
    key: "fence",
    name: "Fence Run",
    material: ItemType.BUILDING_BLOCK,
    count: 2,
    rotations: [0, 1],
  },
];

const size: BuildPaletteInputs["size"] = (blueprint, rotation) =>
  blueprint === "shed"
    ? rotation % 2 === 0
      ? { width: 3, height: 2 }
      : { width: 2, height: 3 }
    : { width: 1, height: 1 };

const KEYS = {
  mode: "Q",
  rotate: "R",
  previous: "Z",
  next: "X",
  cancel: "Escape",
};

describe("ConstructionTool", () => {
  it("cycles mine → build → dismantle and cancels back to mining", () => {
    const tool = new ConstructionTool(BLUEPRINTS);
    expect(tool.mode).toBe("mine");
    expect(tool.cancel()).toBe(false);
    expect(tool.cycleMode()).toBe("build");
    expect(tool.isConstructing).toBe(true);
    expect(tool.cycleMode()).toBe("dismantle");
    expect(tool.cancel()).toBe(true);
    expect(tool.mode).toBe("mine");
    tool.setMode("dismantle");
    tool.reset();
    expect(tool.mode).toBe("mine");
  });

  it("skips build mode when no blueprints are known", () => {
    const tool = new ConstructionTool([]);
    expect(tool.cycleMode()).toBe("dismantle");
    tool.setMode("build");
    expect(tool.mode).toBe("dismantle");
    expect(tool.blueprint).toBeNull();
    expect(tool.rotate()).toBe(0);
  });

  it("rotates through every rotation and reflection, wrapping", () => {
    const tool = new ConstructionTool(BLUEPRINTS);
    const seen = [tool.rotation];
    for (let i = 0; i < 8; i++) seen.push(tool.rotate());
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  });

  it("selects and cycles blueprints, keeping supported rotations", () => {
    const tool = new ConstructionTool(BLUEPRINTS);
    tool.rotate();
    expect(tool.selectBlueprint("fence")).toBe(true);
    expect(tool.mode).toBe("build");
    expect(tool.rotation).toBe(1);
    tool.rotate();
    tool.rotate();
    expect(tool.rotation).toBe(1);
    expect(tool.cycleBlueprint(1)?.key).toBe("shed");
    expect(tool.rotation).toBe(1);
    expect(tool.cycleBlueprint(-1)?.key).toBe("fence");
    expect(tool.selectBlueprint("missing")).toBe(false);
  });

  it("resets an unsupported rotation when switching blueprints", () => {
    const tool = new ConstructionTool(BLUEPRINTS);
    for (let i = 0; i < 5; i++) tool.rotate();
    expect(tool.rotation).toBe(5);
    tool.cycleBlueprint(1);
    expect(tool.rotation).toBe(0);
  });
});

describe("rotationLabel", () => {
  it("names quarter turns and reflections", () => {
    expect(rotationLabel(0)).toBe("0°");
    expect(rotationLabel(3)).toBe("270°");
    expect(rotationLabel(4)).toBe("0° mirrored");
    expect(rotationLabel(7)).toBe("270° mirrored");
  });
});

describe("buildPaletteView", () => {
  const view = (
    tool: ConstructionTool,
    target: BuildPaletteInputs["target"] = { kind: "none" },
    have = 3,
  ): ReturnType<typeof buildPaletteView> =>
    buildPaletteView({
      tool,
      size,
      materialCount: (item) => (item === ItemType.BUILDING_BLOCK ? have : 0),
      materialName: () => "Building Block",
      keys: KEYS,
      target,
    });

  it("lists costs, affordability, and rotated dimensions", () => {
    const tool = new ConstructionTool(BLUEPRINTS);
    tool.selectBlueprint("shed");
    tool.rotate();
    const result = view(tool);
    expect(result.rows).toEqual([
      expect.objectContaining({
        key: "shed",
        selected: true,
        width: 2,
        height: 3,
        have: 3,
        count: 4,
        affordable: false,
      }),
      expect.objectContaining({
        key: "fence",
        selected: false,
        affordable: true,
        width: 1,
        height: 1,
      }),
    ]);
    expect(result.rotation).toBe("90°");
    expect(result.status).toContain("R rotate");
  });

  it("surfaces the blocking reason and ready label", () => {
    const tool = new ConstructionTool(BLUEPRINTS);
    tool.setMode("build");
    expect(view(tool, { kind: "blocked", reason: "Out of reach" })).toEqual(
      expect.objectContaining({
        status: "Out of reach",
        statusKind: "blocked",
      }),
    );
    tool.setMode("dismantle");
    expect(
      view(tool, { kind: "ready", label: "Dismantle Garden Shed" }),
    ).toEqual(
      expect.objectContaining({
        status: "Dismantle Garden Shed",
        statusKind: "ok",
        mode: "dismantle",
      }),
    );
  });

  it("explains the default mining controls", () => {
    const result = view(new ConstructionTool(BLUEPRINTS));
    expect(result.mode).toBe("mine");
    expect(result.status).toContain("Q to build");
  });
});
