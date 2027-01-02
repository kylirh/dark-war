/** Critical health warning and world clock display. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorldClock,
  setWorldTime,
  WorldClock,
} from "../../engine/core/world-clock";
import type { GameState, Player } from "../../engine/types";
import { UI } from "./ui";

class FakeElement {
  public readonly writes: string[] = [];
  public readonly dataset: Record<string, string> = {};
  public readonly hidden = true;
  public readonly style = { setProperty: vi.fn() };
  public readonly replaceChildren = vi.fn();
  private text = "";

  public get textContent(): string {
    return this.text;
  }

  public set textContent(value: string) {
    this.text = value;
    this.writes.push(value);
  }
}

let elements: Map<string, FakeElement>;
let ui: UI;

function element(id: string): FakeElement {
  let found = elements.get(id);
  if (!found) elements.set(id, (found = new FakeElement()));
  return found;
}

beforeEach(() => {
  elements = new Map();
  vi.stubGlobal("document", { getElementById: element });
  ui = new UI();
});

afterEach(() => vi.unstubAllGlobals());

describe("critical health warning", () => {
  function update(hp: number, hpMax = 100): string {
    ui.updateStats({ hp, hpMax, score: 0, resting: false } as Player);
    return element("critical-health").textContent;
  }

  it("announces each critical interval once, even with health hidden", () => {
    expect(update(26)).toBe("");
    expect(update(25)).toBe("Critical health");
    expect(update(24)).toBe("Critical health");
    expect(update(26)).toBe("");
    expect(update(25)).toBe("Critical health");
    expect(element("critical-health").writes).toEqual([
      "Critical health",
      "",
      "Critical health",
    ]);
  });

  it.each([
    ["death", 0, 20],
    ["damage past zero", -5, 20],
    ["recovery", 20, 20],
    ["an invalid maximum", 1, 0],
  ])("clears on %s", (_, hp, hpMax) => {
    expect(update(5, 20)).toBe("Critical health");
    expect(update(hp, hpMax)).toBe("");
  });

  it.each(["clearCriticalHealth", "clearAlerts", "dispose"] as const)(
    "clears through %s",
    (method) => {
      expect(update(1)).toBe("Critical health");
      ui[method]();
      expect(element("critical-health").textContent).toBe("");
    },
  );
});

describe("HUD stat writes", () => {
  function update(hp: number, hpMax: number, resting = false, score = 0) {
    ui.updateStats({ hp, hpMax, score, resting } as Player);
  }
  const widths = () =>
    element("hpbar").style.setProperty.mock.calls.map((call) => call[1]);

  it("writes initial values once and skips unchanged frames", () => {
    update(50, 100);
    update(50, 100);
    expect(element("hp").writes).toEqual(["50/100"]);
    expect(element("resting-status").writes).toEqual([""]);
    expect(element("game-over-score").writes).toEqual(["Score: 0"]);
    expect(widths()).toEqual(["50%"]);
  });

  it("updates text and width independently", () => {
    update(50, 100);
    update(25, 50);
    expect(element("hp").writes).toEqual(["50/100", "25/50"]);
    expect(widths()).toEqual(["50%"]);
    update(25, 50, true);
    expect(element("resting-status").writes).toEqual(["", "RESTING"]);
    expect(element("hp").writes).toHaveLength(2);
    update(25, 50, true, 7);
    expect(element("game-over-score").writes).toEqual(["Score: 0", "Score: 7"]);
    update(10, 50, true, 7);
    expect(widths()).toEqual(["50%", "20%"]);
  });

  it("clamps and handles zero maximum health", () => {
    update(5, 0);
    update(6, 0);
    expect(element("hp").writes).toEqual(["5/0", "6/0"]);
    expect(widths()).toEqual(["0%"]);
    update(200, 100);
    update(-5, 100);
    expect(widths()).toEqual(["0%", "100%", "0%"]);
  });
});

describe("world clock display", () => {
  function show(clock: WorldClock): string[] {
    ui.updateClock({ clock } as GameState);
    return ["phase", "time", "date"].map(
      (part) => element(`world-clock-${part}`).textContent,
    );
  }

  it("follows the clock and writes only when the label changes", () => {
    const clock = createWorldClock();
    expect(show(clock)).toEqual(["Day", "8:00 AM", "Spring 1, Year 1"]);
    clock.ticks++;
    show(clock);
    expect(element("world-clock-time").writes).toHaveLength(1);
    setWorldTime(clock, 1, 21.5);
    expect(show(clock)).toEqual(["Night", "9:30 PM", "Spring 2, Year 1"]);
    expect(element("world-clock").dataset.phase).toBe("night");
  });
});
