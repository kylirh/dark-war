import { describe, expect, it } from "vitest";
import { getWorldTime } from "../../engine/core/world-clock";
import { ambientLight, clockLabel, dateLabel, lampStrength } from "./daylight";

describe("daylight", () => {
  it("leaves midday untouched and keeps night bright enough to read", () => {
    expect(ambientLight(12)).toEqual([1, 1, 1]);
    for (let hour = 0; hour < 24; hour += 0.1) {
      const [r, g, b] = ambientLight(hour);
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeGreaterThan(0.45);
    }
  });

  it("changes gradually through the day, including across midnight", () => {
    for (let step = 0; step < 24 * 60; step++) {
      const now = ambientLight(step / 60);
      const next = ambientLight(((step + 1) / 60) % 24);
      now.forEach((channel, i) =>
        expect(Math.abs(channel - next[i])).toBeLessThan(0.02),
      );
      expect(
        Math.abs(
          lampStrength(step / 60) - lampStrength(((step + 1) / 60) % 24),
        ),
      ).toBeLessThan(0.02);
    }
  });

  it("lights lamps from dusk to dawn", () => {
    expect(lampStrength(12)).toBe(0);
    expect(lampStrength(18.5)).toBeCloseTo(0.5);
    expect(lampStrength(23.99)).toBe(1);
    expect(lampStrength(0)).toBe(1);
    expect(lampStrength(7)).toBe(0);
  });

  it.each([
    [0, "12:00 AM"],
    [8, "8:00 AM"],
    [9.999, "9:50 AM"],
    [12, "12:00 PM"],
    [18 + 50 / 60, "6:50 PM"],
    [23.999, "11:50 PM"],
  ])("formats hour %s as %s", (hour, label) => {
    expect(clockLabel(hour)).toBe(label);
  });

  it("formats the date", () => {
    const time = getWorldTime({ clock: { ticks: 30 * 24_000 } });
    expect(dateLabel(time)).toBe("Summer 3, Year 1");
  });
});
