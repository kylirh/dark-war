/**
 * Client-side Matter Manipulator tool state: which mode the tool is in
 * (mine / build / dismantle), the selected blueprint, and its rotation.
 *
 * Pure and DOM-free so the palette, input routing, and main loop share one
 * deterministic model that unit tests can exercise without the engine's
 * blueprint registry. Nothing here is authoritative — the simulation validates
 * every BUILD/DISMANTLE command it receives.
 */
import { ItemType } from "../../engine/types";

/** The three things a left click can do while the manipulator is out. */
export type ManipulatorMode = "mine" | "build" | "dismantle";

export const MANIPULATOR_MODES: readonly ManipulatorMode[] = [
  "mine",
  "build",
  "dismantle",
];

/** The subset of an engine blueprint the client tool needs. */
export interface BlueprintOption {
  key: string;
  name: string;
  material: ItemType;
  count: number;
  rotations: readonly number[];
}

/** Footprint lookup, normally `buildingSize` from the engine content module. */
export type BlueprintSizeFn = (
  blueprint: string,
  rotation: number,
) => { width: number; height: number };

/** Human label for a rotation id: quarter turns, with 4–7 being reflections. */
export function rotationLabel(rotation: number): string {
  const normalized = ((Math.trunc(rotation) % 8) + 8) % 8;
  const degrees = `${(normalized % 4) * 90}°`;
  return normalized >= 4 ? `${degrees} mirrored` : degrees;
}

/** Mutable tool selection owned by the client for the local player only. */
export class ConstructionTool {
  private currentMode: ManipulatorMode = "mine";
  private blueprintIndex = 0;
  private rotationIndex = 0;

  public constructor(private readonly blueprints: readonly BlueprintOption[]) {}

  public get mode(): ManipulatorMode {
    return this.currentMode;
  }

  /** True when left click places or removes buildings instead of mining. */
  public get isConstructing(): boolean {
    return this.currentMode !== "mine";
  }

  public get blueprint(): BlueprintOption | null {
    return this.blueprints[this.blueprintIndex] ?? null;
  }

  /** The current rotation id, always one the blueprint supports. */
  public get rotation(): number {
    const rotations = this.blueprint?.rotations ?? [];
    return rotations[this.rotationIndex] ?? rotations[0] ?? 0;
  }

  public get options(): readonly BlueprintOption[] {
    return this.blueprints;
  }

  public setMode(mode: ManipulatorMode): void {
    if (mode === "build" && this.blueprints.length === 0) return;
    this.currentMode = mode;
  }

  /** Advance mine → build → dismantle → mine. */
  public cycleMode(): ManipulatorMode {
    const index = MANIPULATOR_MODES.indexOf(this.currentMode);
    let next = MANIPULATOR_MODES[(index + 1) % MANIPULATOR_MODES.length];
    if (next === "build" && this.blueprints.length === 0) next = "dismantle";
    this.currentMode = next;
    return next;
  }

  /** Select a blueprint by key and switch to build mode. */
  public selectBlueprint(key: string): boolean {
    const index = this.blueprints.findIndex((entry) => entry.key === key);
    if (index < 0) return false;
    this.setBlueprintIndex(index);
    this.currentMode = "build";
    return true;
  }

  /** Step through the blueprint list, wrapping at either end. */
  public cycleBlueprint(direction: number): BlueprintOption | null {
    const count = this.blueprints.length;
    if (count === 0) return null;
    const step = direction < 0 ? -1 : 1;
    this.setBlueprintIndex((this.blueprintIndex + step + count) % count);
    return this.blueprint;
  }

  /** Cycle through every rotation/reflection the blueprint allows. */
  public rotate(): number {
    const rotations = this.blueprint?.rotations ?? [];
    if (rotations.length > 0) {
      this.rotationIndex = (this.rotationIndex + 1) % rotations.length;
    }
    return this.rotation;
  }

  /** Back out of a construction mode. Returns false if already mining. */
  public cancel(): boolean {
    if (this.currentMode === "mine") return false;
    this.currentMode = "mine";
    return true;
  }

  /** Forget the mode on world transitions, death, or stowing the tool. */
  public reset(): void {
    this.currentMode = "mine";
  }

  /** Keep the rotation when the next blueprint supports it. */
  private setBlueprintIndex(index: number): void {
    const previous = this.rotation;
    this.blueprintIndex = index;
    const rotations = this.blueprint?.rotations ?? [];
    const kept = rotations.indexOf(previous);
    this.rotationIndex = kept >= 0 ? kept : 0;
  }
}

/** One row of the blueprint palette. */
export interface BlueprintRowView {
  key: string;
  name: string;
  materialName: string;
  count: number;
  have: number;
  affordable: boolean;
  width: number;
  height: number;
  selected: boolean;
}

/** Everything the palette DOM renders, derived once per frame. */
export interface BuildPaletteView {
  mode: ManipulatorMode;
  rows: BlueprintRowView[];
  rotation: string;
  status: string;
  statusKind: "hint" | "ok" | "blocked";
  keys: {
    mode: string;
    rotate: string;
    previous: string;
    next: string;
    cancel: string;
  };
}

/** Inputs for {@link buildPaletteView}. */
export interface BuildPaletteInputs {
  tool: ConstructionTool;
  size: BlueprintSizeFn;
  /** How much of a material the player can spend (matches engine checks). */
  materialCount: (item: ItemType) => number;
  materialName: (item: ItemType) => string;
  keys: BuildPaletteView["keys"];
  /** Validation for the cursor's preview (build) or target (dismantle). */
  target:
    | { kind: "none" }
    | { kind: "blocked"; reason: string }
    | { kind: "ready"; label: string };
}

/** Derive the palette's display state from the tool and the cursor target. */
export function buildPaletteView(inputs: BuildPaletteInputs): BuildPaletteView {
  const { tool, size, materialCount, materialName, keys, target } = inputs;
  const selectedKey = tool.blueprint?.key;
  const rows = tool.options.map((option): BlueprintRowView => {
    const rotation =
      option.key === selectedKey ? tool.rotation : (option.rotations[0] ?? 0);
    const { width, height } = size(option.key, rotation);
    const have = materialCount(option.material);
    return {
      key: option.key,
      name: option.name,
      materialName: materialName(option.material),
      count: option.count,
      have,
      affordable: have >= option.count,
      width,
      height,
      selected: option.key === selectedKey,
    };
  });

  let status: string;
  let statusKind: BuildPaletteView["statusKind"] = "hint";
  if (target.kind === "blocked") {
    status = target.reason;
    statusKind = "blocked";
  } else if (target.kind === "ready") {
    status = target.label;
    statusKind = "ok";
  } else if (tool.mode === "build") {
    status = `Click to build · ${keys.rotate} rotate · ${keys.cancel} cancel`;
  } else if (tool.mode === "dismantle") {
    status = `Click a building to dismantle · ${keys.cancel} cancel`;
  } else {
    status = `Drag to mine · Shift-click to place · ${keys.mode} to build`;
  }

  return {
    mode: tool.mode,
    rows,
    rotation: rotationLabel(tool.rotation),
    status,
    statusKind,
    keys,
  };
}
