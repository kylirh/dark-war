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

it("sends a ship that only fired or was hit", () => {
  const before = createFlightShip("pilot", "retrowflex", 3617, 7400);
  const after = {
    ...before,
    vitals: { ...before.vitals, damagedAt: 77, gunShots: 255, mineShots: 1 },
  };
  const header = { epoch: 1, tick: 78, seq: 2, baseSeq: 1, ack: 0 };
  const bytes = encodeFlightFrame(flightFrame([after], [before], header));
  const frame = decodeFlightFrame(bytes.buffer as ArrayBuffer);
  expect(frame?.upserts[0].vitals).toMatchObject({
    damagedAt: 77,
    gunShots: 255,
    mineShots: 1,
  });
});

it("round-trips the 256-ship limit and rejects every truncated prefix", () => {
  const ships = Array.from({ length: 256 }, (_, index) =>
    createFlightShip(`pilòt-${index}`, "vezrik", index, 42),
  );
  const frame = flightFrame(ships, [], {
    epoch: 1,
    tick: 42,
    seq: 3,
    baseSeq: 0,
    ack: 0,
  });
  const bytes = encodeFlightFrame(frame);
  expect(decodeFlightFrame(Uint8Array.from(bytes).buffer)?.upserts).toEqual(
    ships,
  );
  for (const end of [0, 1, 20, 24, 25, 26, 90, 100, bytes.length - 1]) {
    expect(decodeFlightFrame(bytes.slice(0, end).buffer)).toBeUndefined();
  }
  const encoded = encodeFlightFrame({
    ...frame,
    upserts: [],
    removed: ["pilòt-42"],
  });
  expect(decodeFlightFrame(Uint8Array.from(encoded).buffer)?.removed).toEqual([
    "pilòt-42",
  ]);
  expect(() =>
    encodeFlightFrame({ ...frame, upserts: [], removed: ["ø".repeat(33)] }),
  ).toThrow(RangeError);
});
