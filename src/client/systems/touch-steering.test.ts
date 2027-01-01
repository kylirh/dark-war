import { describe, expect, it } from "vitest";
import { driveToward, pinchStep, steerToward } from "./touch-steering";

describe("steerToward", () => {
  it("walks at full speed toward the finger", () => {
    const { vx, vy } = steerToward(100, 100, 200);
    expect(Math.hypot(vx, vy)).toBeCloseTo(200);
    expect(vx).toBeCloseTo(vy);
  });

  it("stops under the finger", () => {
    expect(steerToward(4, -6, 200)).toEqual({ vx: 0, vy: 0 });
  });

  it("ignores tiny wobbles of a resting finger", () => {
    expect(steerToward(200, 3, 200).vy).toBeCloseTo(0);
    expect(steerToward(200, -3, 200).vy).toBeCloseTo(0);
  });
});

describe("driveToward", () => {
  it("goes straight when already facing the finger", () => {
    expect(driveToward(0, -90, -Math.PI / 2)).toEqual({
      throttle: 1,
      steer: 0,
      brake: false,
    });
  });

  it("turns the short way across the half circle", () => {
    expect(driveToward(-90, -20, Math.PI - 0.2).steer).toBe(1);
    expect(driveToward(-90, 20, -Math.PI + 0.2).steer).toBe(-1);
  });

  it("brakes with the finger on the car", () => {
    expect(driveToward(5, 5, 0).brake).toBe(true);
  });
});

describe("pinchStep", () => {
  it("changes one level per clear pinch", () => {
    expect(pinchStep(100, 150)).toBe(1);
    expect(pinchStep(100, 60)).toBe(-1);
    expect(pinchStep(100, 115)).toBe(0);
    expect(pinchStep(0, 50)).toBe(0);
  });
});
