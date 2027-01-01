import { describe, expect, it } from "vitest";
import { Entity } from "../../engine/types";
import { MotionSmoother } from "./motion-smoother";

const at = (worldX: number, worldY = 0): Entity =>
  ({ id: "a", worldX, worldY }) as Entity;

describe("MotionSmoother", () => {
  it("moves evenly when frames and physics steps do not line up", () => {
    const smoother = new MotionSmoother();
    const step = 1000 / 60;
    let x = 0;
    let waiting = 0;
    const drawn: number[] = [];
    // A 50 Hz screen: some frames hold one step, some hold two.
    for (let frame = 0; frame < 40; frame++) {
      waiting += 20;
      while (waiting >= step) {
        smoother.capture([at(x)]);
        x += 4;
        waiting -= step;
      }
      smoother.setBlend(waiting / step);
      drawn.push(smoother.position(at(x)).x);
    }
    const moves = drawn.slice(2).map((value, i) => value - drawn[i + 1]);
    for (const move of moves) expect(move).toBeCloseTo(4.8, 5);
  });

  it("blends the short way across a wrapped edge", () => {
    const smoother = new MotionSmoother();
    smoother.capture([at(998)]);
    smoother.setBlend(0.5, { width: 1000, height: 1000 });
    expect(smoother.position(at(2)).x).toBe(0);
  });

  it("does not slide through a teleport or invent a past", () => {
    const smoother = new MotionSmoother();
    smoother.setBlend(0);
    expect(smoother.position(at(5)).x).toBe(5);
    smoother.capture([at(0)]);
    expect(smoother.position(at(500)).x).toBe(500);
    smoother.capture([]);
    expect(smoother.position(at(1)).x).toBe(1);
  });
});
