import { describe, expect, it } from "vitest";
import { isCriticalHealth } from "./critical-health";

describe("isCriticalHealth", () => {
  it("includes the exact quarter threshold", () => {
    expect(isCriticalHealth(25, 100)).toBe(true);
    expect(isCriticalHealth(5, 20)).toBe(true);
  });

  it("handles an odd maximum", () => {
    expect(isCriticalHealth(2.5, 10)).toBe(true);
    expect(isCriticalHealth(2, 9)).toBe(true);
    expect(isCriticalHealth(3, 9)).toBe(false);
  });

  it("is not critical just above the threshold", () => {
    expect(isCriticalHealth(26, 100)).toBe(false);
    expect(isCriticalHealth(25.01, 100)).toBe(false);
  });

  it("rejects invalid values", () => {
    expect(isCriticalHealth(Number.NaN, 100)).toBe(false);
    expect(isCriticalHealth(10, Number.NaN)).toBe(false);
    expect(isCriticalHealth(Number.POSITIVE_INFINITY, 100)).toBe(false);
    expect(isCriticalHealth(10, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isCriticalHealth(-5, 100)).toBe(false);
    expect(isCriticalHealth(10, 0)).toBe(false);
    expect(isCriticalHealth(10, -100)).toBe(false);
  });

  it("clears on recovery above the threshold", () => {
    expect(isCriticalHealth(10, 100)).toBe(true);
    expect(isCriticalHealth(60, 100)).toBe(false);
    expect(isCriticalHealth(100, 100)).toBe(false);
  });

  it("is not critical at death", () => {
    expect(isCriticalHealth(0, 100)).toBe(false);
  });
});
