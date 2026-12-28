/** Bounded binary snapshots for ordered flight streams. */
import { FLIGHT_OUTFIT_IDS } from "../engine/flight/flight-equipment";
import { HULLS, HullId } from "../engine/flight/flight-content";
import { createFlightShip, FlightShip } from "../engine/flight/flight-world";

const HULL_IDS = Object.keys(HULLS) as HullId[];
const MAX_SHIPS = 256;
const HEADER_SIZE = 23;
const RECORD_SIZE = 76;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

export interface FlightFrame {
  epoch: number;
  tick: number;
  seq: number;
  baseSeq: number;
  ack: number;
  upserts: FlightShip[];
  removed: string[];
}

function samePose(left: FlightShip, right: FlightShip): boolean {
  return (
    left.hull === right.hull &&
    left.x === right.x &&
    left.y === right.y &&
    left.vx === right.vx &&
    left.vy === right.vy &&
    left.heading === right.heading &&
    left.thrusting === right.thrusting &&
    left.vitals.shield === right.vitals.shield &&
    left.vitals.armor === right.vitals.armor &&
    left.vitals.energy === right.vitals.energy &&
    left.vitals.heat === right.vitals.heat &&
    left.vitals.missiles === right.vitals.missiles &&
    left.vitals.warningUntil === right.vitals.warningUntil &&
    left.vitals.activeUntil === right.vitals.activeUntil &&
    left.vitals.damagedAt === right.vitals.damagedAt &&
    left.vitals.gunShots === right.vitals.gunShots &&
    left.vitals.missileShots === right.vitals.missileShots &&
    left.vitals.mineShots === right.vitals.mineShots &&
    left.vitals.cloaked === right.vitals.cloaked &&
    Boolean(left.vitals.lockId) === Boolean(right.vitals.lockId) &&
    Boolean(left.practice) === Boolean(right.practice) &&
    outfitBits(left) === outfitBits(right)
  );
}

function outfitBits(actor: FlightShip): number {
  return FLIGHT_OUTFIT_IDS.reduce(
    (bits, id, index) =>
      actor.outfits?.includes(id) ? bits | (1 << index) : bits,
    0,
  );
}

/** Build a delta from the recipient's last queued view, or a full frame with base zero. */
export function flightFrame(
  ships: readonly FlightShip[],
  previous: readonly FlightShip[],
  header: Omit<FlightFrame, "upserts" | "removed">,
): FlightFrame {
  const previousById = new Map(previous.map((ship) => [ship.id, ship]));
  const visible = new Set(ships.map((ship) => ship.id));
  return {
    ...header,
    upserts: ships.filter((ship) => {
      const old = previousById.get(ship.id);
      return !old || !samePose(old, ship);
    }),
    removed: previous
      .filter((ship) => !visible.has(ship.id))
      .map((ship) => ship.id),
  };
}

/** Preserve full kinematic precision for authoritative reconciliation. */
export function encodeFlightFrame(frame: FlightFrame): Uint8Array {
  const ids = [...frame.upserts.map((ship) => ship.id), ...frame.removed].map(
    (id) => textEncoder.encode(id),
  );
  if (
    frame.upserts.length > MAX_SHIPS ||
    frame.removed.length > MAX_SHIPS ||
    ids.some((id) => id.length < 1 || id.length > 64)
  )
    throw new RangeError("Flight frame exceeds wire limits");
  const bytes = new Uint8Array(
    HEADER_SIZE +
      2 +
      ids.reduce((size, id) => size + 1 + id.length, 0) +
      RECORD_SIZE * frame.upserts.length,
  );
  const data = new DataView(bytes.buffer);
  data.setUint8(0, 0xf1);
  [frame.epoch, frame.tick, frame.seq, frame.baseSeq, frame.ack].forEach(
    (value, index) => data.setUint32(1 + index * 4, value),
  );
  data.setUint16(21, frame.upserts.length);
  data.setUint16(23, frame.removed.length);
  let offset = 25;
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index];
    data.setUint8(offset++, id.length);
    bytes.set(id, offset);
    offset += id.length;
    const ship = frame.upserts[index];
    if (!ship) continue;
    data.setUint8(offset++, HULL_IDS.indexOf(ship.hull));
    data.setInt8(offset++, ship.thrusting);
    for (const value of [ship.x, ship.y, ship.vx, ship.vy, ship.heading]) {
      data.setFloat64(offset, value);
      offset += 8;
    }
    data.setUint8(
      offset++,
      (ship.hostile ? 1 : 0) |
        (ship.vitals.cloaked ? 2 : 0) |
        (ship.vitals.lockId ? 4 : 0) |
        (ship.practice ? 8 : 0),
    );
    data.setUint8(offset++, ship.vitals.missiles);
    data.setUint8(offset++, outfitBits(ship));
    for (const value of [
      ship.vitals.shield,
      ship.vitals.armor,
      ship.vitals.energy,
      ship.vitals.heat,
    ]) {
      data.setFloat32(offset, value);
      offset += 4;
    }
    data.setUint32(offset, ship.vitals.warningUntil);
    data.setUint32(offset + 4, ship.vitals.activeUntil);
    // Signed: a ship that was never hit carries a tick before zero.
    data.setInt32(offset + 8, ship.vitals.damagedAt);
    data.setUint8(offset + 12, ship.vitals.gunShots);
    data.setUint8(offset + 13, ship.vitals.missileShots);
    data.setUint8(offset + 14, ship.vitals.mineShots);
    offset += 15;
  }
  return bytes;
}

/** Reject truncated, excessive, or non-finite network payloads. */
export function decodeFlightFrame(
  buffer: ArrayBuffer,
): FlightFrame | undefined {
  if (buffer.byteLength < 25) return undefined;
  const data = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (data.getUint8(0) !== 0xf1) return undefined;
  const count = data.getUint16(21);
  const removals = data.getUint16(23);
  if (count > MAX_SHIPS || removals > MAX_SHIPS) return undefined;
  const upserts: FlightShip[] = [];
  const removed: string[] = [];
  let offset = 25;
  const seen = new Set<string>();
  try {
    for (let index = 0; index < count + removals; index++) {
      const length = data.getUint8(offset++);
      if (!length || length > 64 || offset + length > bytes.length)
        return undefined;
      const id = textDecoder.decode(bytes.subarray(offset, offset + length));
      offset += length;
      if (seen.has(id)) return undefined;
      seen.add(id);
      if (index >= count) {
        removed.push(id);
        continue;
      }
      if (offset + RECORD_SIZE > bytes.length) return undefined;
      const hull = HULL_IDS[data.getUint8(offset++)];
      const thrust = data.getInt8(offset++);
      if (!hull || (thrust !== -1 && thrust !== 0 && thrust !== 1))
        return undefined;
      const values = [0, 8, 16, 24, 32].map((delta) =>
        data.getFloat64(offset + delta),
      );
      offset += 40;
      if (values.some((value) => !Number.isFinite(value))) return undefined;
      const [x, y, vx, vy, heading] = values;
      const flags = data.getUint8(offset++);
      const missiles = data.getUint8(offset++);
      const outfits = data.getUint8(offset++);
      const [shield, armor, energy, heat] = [0, 4, 8, 12].map((delta) =>
        data.getFloat32(offset + delta),
      );
      if (
        [shield, armor, energy, heat].some((value) => !Number.isFinite(value))
      )
        return undefined;
      offset += 16;
      const warningUntil = data.getUint32(offset);
      const activeUntil = data.getUint32(offset + 4);
      const damagedAt = data.getInt32(offset + 8);
      const gunShots = data.getUint8(offset + 12);
      const missileShots = data.getUint8(offset + 13);
      const mineShots = data.getUint8(offset + 14);
      offset += 15;
      const actor = createFlightShip(id, hull, x, y, heading);
      Object.assign(actor.vitals, {
        shield,
        armor,
        energy,
        heat,
        missiles,
        cloaked: !!(flags & 2),
        ...(flags & 4 && { lockId: "locked" }),
        warningUntil,
        activeUntil,
        damagedAt,
        gunShots,
        missileShots,
        mineShots,
      });
      upserts.push({
        ...actor,
        vx,
        vy,
        thrusting: thrust,
        ...(flags & 1 && { hostile: true }),
        ...(flags & 8 && { practice: true }),
        ...(outfits && {
          outfits: FLIGHT_OUTFIT_IDS.filter(
            (_, index) => outfits & (1 << index),
          ),
        }),
      });
    }
  } catch {
    return undefined;
  }
  if (offset !== bytes.length) return undefined;
  return {
    epoch: data.getUint32(1),
    tick: data.getUint32(5),
    seq: data.getUint32(9),
    baseSeq: data.getUint32(13),
    ack: data.getUint32(17),
    upserts,
    removed,
  };
}
