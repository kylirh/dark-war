/** Check the shared Taurus body states independently of heading. */
import { expect, it } from "vitest";
import { taurusFrameX } from "./taurus-frame";

it("lights the brakes only while moving and prioritizes the wreck", (): void => {
  expect(taurusFrameX(true, false, 50)).toBe(64);
  expect(taurusFrameX(true, true, 1)).toBe(64);
  expect(taurusFrameX(true, true, 50)).toBe(128);
  expect(taurusFrameX(false, true, 50)).toBe(0);
});
