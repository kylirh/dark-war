import {
  FixtureType,
  GroundType,
  StructureType,
} from "../src/engine/core/world-semantics";
/** Exercise real WebSockets and binary flight frames alongside an occupied surface room. */
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { saveRoomCheckpoint, SavedRoomPilot } from "../server/room-checkpoint";
import {
  RoomTiming,
  startMultiplayerServer,
} from "../server/multiplayer-server";
import { Game } from "../src/engine/core/game";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import {
  FLIGHT_DOCKS,
  HULLS,
  HullId,
} from "../src/engine/flight/flight-content";
import {
  createFlightShip,
  createFlightSystem,
} from "../src/engine/flight/flight-world";
import { decodeFlightFrame } from "../src/net/flight-snapshot";
import { PROTOCOL_VERSION } from "../src/net/protocol";

const FLIGHT_PILOTS = 32;
const GROUND_PILOTS = 8;
const SEED = 443;
const HULL_IDS = Object.keys(HULLS) as HullId[];

function credential(index: number): string {
  return index.toString(16).padStart(64, "0");
}

function installFixture(directory: string): [number, number] {
  const terminal = new Game({ mode: "online", worldSeed: SEED });
  terminal.resetToWorld(FLIGHT_DOCKS.baddlar.address);
  const flight = createFlightSystem(SEED);
  for (let index = flight.rocks.length; index < 150; index++) {
    flight.rocks.push({
      rockId: 500 + index,
      x: 1000 + index * 17,
      y: 500,
      radius: 14,
      integrity: 12,
    });
  }
  flight.nextRockId = 700;
  while (flight.ships.length < 24) {
    const index = flight.ships.length;
    const x = 5000 + (index % 6) * 355;
    const y = 3850 + Math.floor(index / 6) * 375;
    flight.ships.push({
      ...createFlightShip(
        `load-npc:${index}`,
        HULL_IDS[index % HULL_IDS.length],
        x,
        y,
      ),
      home: { x, y },
      npc: "sentry",
      hostile: true,
    });
  }
  const pilots: SavedRoomPilot[] = [];
  for (let index = 0; index < FLIGHT_PILOTS; index++) {
    const player = terminal.addNetworkPlayer(`load-pilot:${index}`);
    setPositionFromGrid(player, 15, 12);
    const hull = HULL_IDS[index % HULL_IDS.length];
    player.pilot = {
      hulls: [hull],
      salvageClaims: [],
      selectedHull: hull,
      lastDock: "baddlar",
    };
    const ship = createFlightShip(
      player.id,
      hull,
      4870 + (index % 8) * 50,
      4380 + Math.floor(index / 8) * 66,
    );
    // Keep the synthetic clients airborne for the whole measurement.
    ship.vitals.armor = 50000;
    pilots.push({
      verifier: createHash("sha256").update(credential(index)).digest("hex"),
      address: FLIGHT_DOCKS.baddlar.address,
      player: terminal.serializePilot(player),
      ship,
    });
  }
  saveRoomCheckpoint(directory, "flight-mixed", {
    seed: SEED,
    worlds: [terminal.serialize()],
    pilots,
    flight,
  });
  const surface = new Game({ mode: "online", worldSeed: SEED });
  surface.reset(0);
  const plane = surface.getState().worldPlane;
  const [startX, startY] = surface.getState().playerStart;
  const cropX = startX + 1;
  plane.editCell(cropX, startY, {
    ground: GroundType.DIRT,
    structure: StructureType.NONE,
    fixture: FixtureType.GARDEN,
  });
  plane.plots.set(plane.indexFor(cropX, startY), {
    wetSeconds: 600,
    crop: {
      kind: "corn",
      stage: "ripe",
      growthSeconds: 0,
      drySeconds: 0,
      harvests: 0,
    },
  });
  saveRoomCheckpoint(directory, "ground-mixed", {
    seed: SEED,
    worlds: [surface.serialize()],
  });
  return [cropX, startY];
}

interface Robot {
  socket: WebSocket;
  epoch: number;
  seq: number;
  serverTick: number;
  nextTick: number;
  bytes: number;
  frames: number;
  invalid: number;
  active: boolean;
  flightFrames: number;
}
function send(robot: Robot, message: object): void {
  if (robot.socket.readyState === WebSocket.OPEN)
    robot.socket.send(JSON.stringify(message));
}

async function joinRoom(
  port: number,
  index: number,
  flight: boolean,
): Promise<Robot> {
  const socket = new WebSocket(
    `ws://127.0.0.1:${port}/?room=${flight ? "flight-mixed" : "ground-mixed"}&name=bot-${index}`,
    [`pilot.${credential(index)}`],
  );
  const robot: Robot = {
    socket,
    epoch: 0,
    seq: 0,
    serverTick: 0,
    nextTick: 0,
    bytes: 0,
    frames: 0,
    invalid: 0,
    active: false,
    flightFrames: 0,
  };
  socket.on("message", (data, binary) => {
    const raw = data as Buffer;
    robot.bytes += raw.length;
    if (binary) {
      const frame = decodeFlightFrame(Uint8Array.from(raw).buffer);
      if (!frame) {
        robot.invalid++;
        return;
      }
      robot.serverTick = frame.tick;
      robot.frames++;
      robot.flightFrames++;
      robot.active = true;
      return;
    }
    const message = JSON.parse(raw.toString()) as {
      type: string;
      epoch?: number;
      protocolVersion?: number;
    };
    if (
      message.type === "welcome" &&
      message.protocolVersion !== PROTOCOL_VERSION
    )
      robot.invalid++;
    if (message.type === "flight_mode") {
      if (robot.epoch !== message.epoch) {
        robot.epoch = message.epoch ?? 0;
        robot.seq = 0;
        robot.nextTick = 0;
      }
    } else if (
      message.type === "state_full" ||
      message.type === "state_delta"
    ) {
      robot.frames++;
      robot.active = false;
    }
  });
  await once(socket, "message");
  return robot;
}

function sampleTimings(samples: RoomTiming[], room: string): object {
  const rows = samples.filter((sample) => sample.room === room);
  const stats = (field: "flightMs" | "cycleMs" | "publishMs"): number[] => {
    const sorted = rows.map((sample) => sample[field]).sort((a, b) => a - b);
    return [0.5, 0.95, 0.99].map((p) =>
      Number((sorted[Math.floor(sorted.length * p)] ?? 0).toFixed(3)),
    );
  };
  return {
    samples: rows.length,
    flightMs: stats("flightMs"),
    cycleMs: stats("cycleMs"),
    publishMs: stats("publishMs"),
    maxQueuedBytes: rows.reduce(
      (max, row) => Math.max(max, row.maxQueuedBytes),
      0,
    ),
    peakShips: rows.reduce((max, row) => Math.max(max, row.ships), 0),
    peakProjectiles: rows.reduce(
      (max, row) => Math.max(max, row.projectiles),
      0,
    ),
    overruns: rows.filter((row) => row.cycleMs > 50).length,
  };
}

async function main(): Promise<void> {
  const duration = Math.max(2, Number(process.argv[2] ?? 300)) * 1000;
  const directory = await mkdtemp(join(tmpdir(), "dark-war-mixed-load-"));
  const timings: RoomTiming[] = [];
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  const [cropX, cropY] = installFixture(directory);
  const server = await startMultiplayerServer(0, directory, (sample) =>
    timings.push(sample),
  );
  const flight: Robot[] = [];
  const ground: Robot[] = [];
  try {
    for (let index = 0; index < FLIGHT_PILOTS; index++)
      flight.push(await joinRoom(server.port, index, true));
    for (let index = 0; index < GROUND_PILOTS; index++)
      ground.push(await joinRoom(server.port, FLIGHT_PILOTS + index, false));
    send(flight[0], { type: "start_game" });
    send(ground[0], { type: "start_game" });
    await delay(1000);
    if (flight.some((robot) => !robot.active))
      throw new Error("A flight bot failed to get its binary keyframe");
    for (const robot of [...flight, ...ground]) robot.bytes = robot.frames = 0;
    timings.length = 0;
    send(ground[0], {
      type: "action",
      seq: 1,
      action: { type: "HARVEST", tileX: cropX, tileY: cropY },
    });
    loopDelay.enable();
    const start = performance.now();
    for (let step = 0; performance.now() - start < duration; step++) {
      for (const [index, robot] of flight.entries()) {
        if (!robot.active) continue;
        const tick = Math.max(robot.nextTick, robot.serverTick + 7);
        if (tick > robot.serverTick + 13) continue;
        robot.nextTick = tick + 3;
        const samples = [0, 1, 2].map((offset) => ({
          seq: ++robot.seq,
          tick: tick + offset,
          thrust: step % 16 < 8 ? 1 : 0,
          turn: (step + index) % 13 < 6 ? 1 : -1,
          brake: step % 24 > 19,
          primary: true,
          secondary: step % 10 < 6,
          scan: step % 40 === 0,
          scoop: true,
        }));
        send(robot, { type: "flight_input", epoch: robot.epoch, samples });
      }
      for (const [index, robot] of ground.entries())
        send(robot, {
          type: "velocity",
          vx: step % 32 < 16 ? 30 : -30,
          vy: (step + index) % 22 < 11 ? 40 : -40,
          seq: step + 2,
        });
      await delay(50);
    }
    const seconds = (performance.now() - start) / 1000;
    const transport = (robots: Robot[]): object => ({
      bytesPerClientSecond: Math.round(
        robots.reduce((sum, bot) => sum + bot.bytes, 0) /
          robots.length /
          seconds,
      ),
      framesPerClientSecond: Number(
        (
          robots.reduce((sum, bot) => sum + bot.frames, 0) /
          robots.length /
          seconds
        ).toFixed(2),
      ),
      flightFrames: robots.reduce((sum, bot) => sum + bot.flightFrames, 0),
      invalid: robots.reduce((sum, bot) => sum + bot.invalid, 0),
    });
    console.log(
      JSON.stringify(
        {
          machine: cpus()[0].model,
          seconds,
          flightPilots: flight.length,
          groundPilots: ground.length,
          flight: {
            ...sampleTimings(timings, "flight-mixed"),
            ...transport(flight),
          },
          ground: {
            ...sampleTimings(timings, "ground-mixed"),
            ...transport(ground),
          },
          eventLoopP95Ms: loopDelay.percentile(95) / 1e6,
        },
        null,
        2,
      ),
    );
  } finally {
    loopDelay.disable();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
