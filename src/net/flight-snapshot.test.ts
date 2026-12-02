/** Flight frame tests cover delta baselines and malformed wire data. */
import { expect, it } from "vitest";
import { createFlightShip } from "../engine/flight/flight-world";
import {
  decodeFlightFrame,
  encodeFlightFrame,
  flightFrame,
} from "./flight-snapshot";

it("encodes an exact kinematic delta from the last queued view", () => {
  const before = createFlightShip("pilot", "retrowflex", 3617, 7400);
  const removed = createFlightShip("other", "avarren", 3620, 7400);
  const after = { ...before, heading: Math.PI / 9, vx: -9.518 };
  const delta = flightFrame([after], [before, removed], {
    epoch: 2,
    tick: 61,
    seq: 10,
    baseSeq: 9,
    ack: 51,
  });
  const encoded = encodeFlightFrame(delta);
  const decoded = decodeFlightFrame(encoded.buffer as ArrayBuffer);
  expect(decoded).toMatchObject({
    epoch: 2,
    tick: 61,
    seq: 10,
    ack: 51,
    baseSeq: 9,
    removed: ["other"],
  });
  expect(decoded?.upserts[0]).toEqual({
    ...after,
    previousHeading: after.heading,
  });
  expect(decodeFlightFrame(encoded.slice(0, -1).buffer)).toBeUndefined();
});
