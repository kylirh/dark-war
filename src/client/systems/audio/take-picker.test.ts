/** Verifies that repeated cues vary. */

import { describe, expect, it } from "vitest";
import { TakePicker } from "./take-picker";

describe("TakePicker", () => {
  it("never plays the same take twice in a row and uses them all", () => {
    const picker = new TakePicker();
    const takes = ["a", "b", "c"];
    const heard = Array.from({ length: 200 }, () => picker.pick("hit", takes));
    for (let i = 1; i < heard.length; i++)
      expect(heard[i]).not.toBe(heard[i - 1]);
    expect(new Set(heard)).toEqual(new Set(takes));
  });

  it("repeats a cue that has only one take", () => {
    const picker = new TakePicker();
    expect(picker.pick("bell", ["bell"])).toBe("bell");
    expect(picker.pick("bell", ["bell"])).toBe("bell");
  });
});
