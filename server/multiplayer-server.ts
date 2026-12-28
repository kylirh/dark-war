import { taurus, seated } from "../src/engine/entities/vehicle-entity";
import {
  interactCar,
  releaseRider,
  resetStuckCar,
  recoverCar,
  exitPosition,
} from "../src/engine/systems/vehicle-seats";
import { carSurface } from "../src/engine/systems/vehicle-motion";
import { emitPlayerAlert } from "../src/engine/utils/player-alerts";
import { flightTowReady } from "../src/engine/flight/flight-ecology";
import { inProtectedAirspace } from "../src/engine/flight/flight-combat";
import {
  freightUnits,
  loadFlightHull,
  maxCargo,
  parkFlightHull,
} from "../src/engine/flight/flight-equipment";
import { cargoUnits } from "../src/engine/flight/port-services";
import {
  FLIGHT_DOCKS,
  FlightDockId,
  isOpenFlightDock,
  HULLS,
  HullId,
} from "../src/engine/flight/flight-content";
import {
  canDock,
  createFlightSystem,
  FlightShip,
  FlightState,
  launchFlightShip,
  stepFlight,
} from "../src/engine/flight/flight-world";
import {
  FLIGHT_IDLE,
  FLIGHT_STEP_SECONDS,
  FlightControls,
} from "../src/engine/flight/flight-controls";
import { atFlightPort } from "../src/engine/flight/pilot-progress";
import { encodeFlightFrame, flightFrame } from "../src/net/flight-snapshot";
import {
  FLIGHT_CLOCK_INTERVAL,
  FLIGHT_INPUT_HOLD,
  FLIGHT_INPUT_WINDOW,
  FLIGHT_SUBSTEPS,
  FlightObjects,
  FlightInputSample,
  FlightMode,
  isFlightInput,
} from "../src/net/flight-input";
import { createHash } from "node:crypto";
import {
  createRoomCheckpointWriter,
  RoomCheckpointWriter,
} from "./room-checkpoint-writer";
import {
  holeDestinationFor,
  resolveWorldLanding,
} from "../src/engine/core/world-transition";
import { applyFallLandingDamage } from "../src/engine/systems/simulation/falling";
import { prepareFallLanding } from "../src/engine/core/vertical-layout";
import { TRI_CORNE_GRAZING_TILES } from "../src/engine/content/tri-cornes";
import { RNG } from "../src/engine/utils/rng";
import { join } from "node:path";
import { importOfflineRoom, OfflineRoom } from "./offline-room";
import { loadRoomCheckpoint, SavedRoomPilot } from "./room-checkpoint";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { RawData, WebSocket, WebSocketServer } from "ws";
import { Game } from "../src/engine/core/game";
import { Physics } from "../src/engine/systems/physics";
import { stepSimulationTick } from "../src/engine/systems/simulation/tick";
import {
  enqueueCommand,
  resolveCommand,
} from "../src/engine/systems/simulation/commands";
import {
  REST_TIME_SCALE,
  SIM_DT_MS,
} from "../src/engine/systems/simulation/constants";
import {
  isNetworkAction,
  NetworkAction,
  PROTOCOL_VERSION,
} from "../src/net/protocol";
import { computeStateDelta, requiresKeyframe } from "../src/net/state-delta";
import { Sound } from "../src/client/systems/sound";
import {
  CELL_CONFIG,
  CommandData,
  CommandType,
  EntityKind,
  INVENTORY_BAR_SIZE,
  MonsterType,
  ONLINE_TIME_SCALE,
  SerializedState,
  TileType,
} from "../src/engine/types";
import { areAllLivingPlayersResting } from "../src/engine/systems/simulation/sim-helpers";
import {
  getWeaponForSlot,
  swapInventorySlots,
} from "../src/engine/utils/inventory";
import {
  depthForWorldAddress,
  portalAt,
  WorldAddress,
  WorldPortalDestination,
  worldAddressForDepth,
  worldAddressKey,
} from "../src/engine/core/world-space";
import {
  advanceWorldClock,
  createWorldClock,
  WorldClock,
} from "../src/engine/core/world-clock";
import {
  emitWorldTextCallout,
  sanitizeWorldCalloutText,
} from "../src/engine/utils/world-callouts";
import { setDebug } from "../src/engine/utils/debug";

// Seed the engine debug flag from the environment. This wiring lives in the
// entry point rather than in engine/utils/debug.ts so the engine module stays
// free of `process` and loadable in the browser. See docs/ARCHITECTURE.md.
setDebug(process.env.VITE_DEBUG === "true");

// Force a fresh keyframe at least this often (in broadcasts) so a client that
// somehow drifted re-baselines within a few seconds. ~5s at 20 broadcasts/sec.
const KEYFRAME_INTERVAL = 100;

const PLAYER_CALLOUT_COOLDOWN_MS = 650;

// ─── Protocol types ────────────────────────────────────────────────────────────

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
}

type RoomPhase = "lobby" | "playing";

type IncomingMessage2 =
  | { type: "velocity"; vx: number; vy: number; seq?: number }
  | { type: "action"; action: NetworkAction; seq?: number }
  | { type: "select_weapon"; slot: number }
  | { type: "inventory_swap"; from: number; to: number }
  | { type: "new_game" }
  | { type: "start_game" }
  | { type: "set_name"; name: string }
  | { type: "request_respawn" }
  | { type: "request_keyframe" }
  | { type: "flight_board"; hull: HullId }
  | { type: "flight_input"; epoch: number; samples: FlightInputSample[] }
  | { type: "flight_land"; epoch: number; dock: FlightDockId };

interface RoomClient {
  socket: WebSocket;
  playerId: string;
  name: string;
  verifier?: string;
  flightEpoch: number;
  flightBaseline: FlightShip[];
  flightBaseSeq: number;
  flightKnownShots: Set<number>;
  flightRockRevision: number;
  knownRockIds: Set<number>;
  lastFlightStatus: string;
  /** World time last sent to this pilot. */
  lastFlightClock: number;
  lastFlightKeyframeAt: number;
  flightNeedsKeyframe: boolean;
  flightStalledSince?: number;
  flightInputs: Map<number, FlightInputSample>;
  flightControl: FlightControls;
  flightLastApplied: number;
  flightLastInputTick: number;
  // Highest input seq we have processed from this client, echoed back in
  // state messages so the client can reconcile its prediction.
  lastProcessedSeq: number;
  // Delta-broadcast bookkeeping: the last full state we sent this client
  // (their baseline) plus the monotonic ids used to keep deltas aligned.
  baseline: SerializedState | null;
  stateSeq: number;
  baselineSeq: number;
  lastKeyframeSeq: number;
  needsKeyframe: boolean;
  lastCalloutAtMs: number;
}

// ─── Validation helpers ────────────────────────────────────────────────────────

function toFiniteNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function toCardinalStep(value: unknown): number | null {
  const n = toFiniteNumber(value);
  if (n === null) return null;
  const rounded = Math.round(n);
  if (rounded < -1 || rounded > 1) return null;
  return rounded;
}

type WorldEditAction = Extract<
  NetworkAction,
  { type: "MINE" | "PLACE_BLOCK" | "SHAPE_TERRAIN" | "BUILD" | "DISMANTLE" }
>;

/** Matter Manipulator edits: replay-gated and pinned to one world plane. */
const WORLD_EDIT_ACTIONS: ReadonlySet<NetworkAction["type"]> = new Set([
  "MINE",
  "PLACE_BLOCK",
  "SHAPE_TERRAIN",
  "BUILD",
  "DISMANTLE",
]);

/**
 * Rebuild engine command data from a validated wire action, copying only the
 * engine fields so the transport-only `worldKey` (and any stray keys) never
 * reach the simulation.
 */
function worldEditCommandData(
  action: WorldEditAction,
): Extract<CommandData, { type: WorldEditAction["type"] }> {
  const { tileX, tileY } = action;
  switch (action.type) {
    case "MINE":
      return { type: "MINE", tileX, tileY };
    case "PLACE_BLOCK":
      return { type: "PLACE_BLOCK", tileX, tileY, itemType: action.itemType };
    case "SHAPE_TERRAIN":
      return { type: "SHAPE_TERRAIN", tileX, tileY, delta: action.delta };
    case "BUILD":
      return {
        type: "BUILD",
        tileX,
        tileY,
        blueprint: action.blueprint,
        rotation: action.rotation,
      };
    case "DISMANTLE":
      return { type: "DISMANTLE", tileX, tileY, buildingId: action.buildingId };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isIncomingMessage(value: unknown): value is IncomingMessage2 {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  if (value.type === "set_name") return typeof value.name === "string";
  if (value.type === "flight_board")
    return (
      typeof value.hull === "string" &&
      Object.prototype.hasOwnProperty.call(HULLS, value.hull)
    );
  if (value.type === "flight_land")
    return Number.isSafeInteger(value.epoch) && isOpenFlightDock(value.dock);
  if (value.type === "flight_input")
    return (
      Number.isSafeInteger(value.epoch) &&
      Array.isArray(value.samples) &&
      value.samples.length <= FLIGHT_SUBSTEPS &&
      value.samples.every(isFlightInput)
    );
  return (
    value.type === "velocity" ||
    value.type === "action" ||
    value.type === "select_weapon" ||
    value.type === "inventory_swap" ||
    value.type === "new_game" ||
    value.type === "start_game" ||
    value.type === "request_respawn" ||
    value.type === "request_keyframe"
  );
}

// ─── Level world ─────────────────────────────────────────────────────────────
//
// Each depth is its own simulated world (map + entities + physics), shared by
// every player currently on that depth. Players migrate between worlds when
// they take stairs or fall through holes; empty worlds are frozen (not stepped)
// but keep their state so they're intact when someone returns.

class LevelWorld {
  readonly players = new Set<string>();
  constructor(
    readonly address: WorldAddress,
    readonly depth: number,
    readonly game: Game,
    readonly physics: Physics,
  ) {}
}

// ─── Room session ──────────────────────────────────────────────────────────────

export interface RoomTiming {
  room: string;
  cycleMs: number;
  flightMs: number;
  publishMs: number;
  maxQueuedBytes: number;
  ships: number;
  projectiles: number;
}

export class RoomSession {
  private readonly id: string;
  private readonly worlds = new Map<string, LevelWorld>();
  private flightWorld?: FlightState;
  private readonly flyingPilots = new Map<string, SavedRoomPilot>();
  private readonly disconnectedFlight = new Map<string, number>();
  private stopping = false;
  private flightClock = 0;
  private flightDebt = 0;
  private readonly playerLocation = new Map<string, string>();
  private readonly clients = new Map<WebSocket, RoomClient>();
  private readonly closeRoom: (roomId: string) => void;
  private tickHandle: NodeJS.Timeout | null = null;
  private phase: RoomPhase = "lobby";
  private readonly worldSeed: number;
  /** One date for the whole room, shared by reference with every plane. */
  private readonly clock: WorldClock;
  private readonly pilotVerifiers = new Map<string, string>();
  private readonly suspendedPilots = new Map<string, SavedRoomPilot>();
  private readonly checkpointWriter?: RoomCheckpointWriter;
  private checkpointed = false;
  private reservedHost?: string;
  private pendingImport = false;
  private nextCheckpointAt = 0;
  private hostPlayerId: string | null = null;

  constructor(
    id: string,
    closeRoom: (roomId: string) => void,
    private readonly saveDirectory?: string,
    private readonly onTiming?: (sample: RoomTiming) => void,
    transfer?: OfflineRoom,
  ) {
    this.id = id;
    this.closeRoom = closeRoom;
    const existing = saveDirectory
      ? loadRoomCheckpoint(saveDirectory, id)
      : undefined;
    if (existing && transfer)
      throw new Error("A shared world with this name already exists");
    const saved = transfer ? importOfflineRoom(transfer) : existing;
    if (transfer) {
      this.pendingImport = true;
      this.reservedHost = transfer.state.player.id;
    }
    this.worldSeed = saved?.seed ?? RNG.int(0x40000000);
    this.clock = createWorldClock(saved?.worlds[0]?.clock.ticks);
    this.checkpointed = saved !== undefined;
    this.flightWorld = saved?.flight;
    if (saveDirectory)
      this.checkpointWriter = createRoomCheckpointWriter(saveDirectory, id);
    for (const pilot of saved?.pilots ?? []) {
      this.pilotVerifiers.set(pilot.verifier, pilot.player.id);
      this.suspendedPilots.set(pilot.player.id, pilot);
    }
    for (const state of saved?.worlds ?? []) {
      const address = {
        spaceId: state.worldSpaceId,
        planeId: state.worldPlaneId,
      };
      const world = this.getOrCreateWorld(address, state.depth);
      // Offline cached planes lack a spawn. Reuse the seeded entry for each.
      if (transfer && state !== saved?.worlds[0])
        state.playerStart = world.game.getState().playerStart;
      world.game.deserialize(state);
      for (const player of [...world.game.getState().players]) {
        world.game.detachPlayer(player.id);
      }
      const ground = world.game.getState();
      const car = taurus(ground);
      if (car) {
        car.seats = [];
        car.parkedSince = 0;
        car.velocityX = car.velocityY = 0;
        car.handingOver = false;
        car.braking = true;
        car.generation++;
        if (carSurface(car, ground.tiles) <= 0.55 || !exitPosition(ground, car))
          recoverCar(ground, car);
        // resumeNetworkPlayer reserves a distinct walkable tile clear of the car on join.
      }
      world.physics.rebuildAll(ground);
    }
    // Pre-create the entry world (the outside city, depth 0).
    this.getOrCreateDepthWorld(0);
  }

  /** Commit only after the desktop validated its first authoritative frame. */
  public async confirmImport(): Promise<boolean> {
    if (
      !this.pendingImport ||
      this.phase !== "playing" ||
      this.hostPlayerId !== this.reservedHost
    )
      return false;
    this.pendingImport = false;
    this.checkpointed = false;
    await this.checkpoint();
    if (!this.checkpointed) {
      this.pendingImport = true;
      return false;
    }
    this.reservedHost = undefined;
    return true;
  }

  /** Flush rooms with farm plots or changes to the permanent surface population. */
  public async checkpoint(): Promise<void> {
    if (
      this.pendingImport ||
      !this.checkpointWriter ||
      (!this.checkpointed &&
        this.suspendedPilots.size === 0 &&
        this.disconnectedFlight.size === 0 &&
        ![...this.clients.values()].some(
          (client) =>
            client.verifier &&
            (this.playerLocation.has(client.playerId) ||
              this.flyingPilots.has(client.playerId)),
        ) &&
        ![...this.worlds.values()].some(({ game }) => {
          const state = game.getState();
          if (state.worldPlane.plots.size > 0 || taurus(state)) return true;
          if (state.levelKind !== "outside") return false;
          const herd = state.entities.filter(
            (entity) =>
              entity.kind === EntityKind.MONSTER &&
              entity.type === MonsterType.TRI_CORNE,
          );
          return (
            herd.length !== TRI_CORNE_GRAZING_TILES.length ||
            herd.some(
              (member) =>
                member.kind === EntityKind.MONSTER &&
                (!member.peaceful || member.hp < member.hpMax),
            )
          );
        }))
    )
      return;
    try {
      const pilots = new Map(this.suspendedPilots);
      for (const playerId of this.disconnectedFlight.keys()) {
        const pilot = this.flyingPilots.get(playerId);
        const ship = this.flightWorld?.ships.find(
          (actor) => actor.id === playerId,
        );
        if (pilot && ship)
          pilots.set(playerId, { ...pilot, ship: structuredClone(ship) });
      }
      for (const client of this.clients.values()) {
        const pilot = this.capturePilot(client);
        if (pilot) pilots.set(client.playerId, pilot);
      }
      const pending = this.checkpointWriter.write({
        seed: this.worldSeed,
        pilots: [...pilots.values()],
        ...(this.flightWorld && {
          flight: structuredClone({
            ...this.flightWorld,
            ships: this.flightWorld.ships.filter(
              (ship) => !this.flyingPilots.has(ship.id),
            ),
          }),
        }),
        worlds: [...this.worlds.values()].map(({ game }) => {
          const state = game.serialize();
          // The serializer requires a player to hydrate. Use a temporary
          // fallback when a saved plane is unoccupied.
          return { ...state, players: [state.player] };
        }),
      });
      if (await pending) this.checkpointed = true;
    } catch (error) {
      console.error(`[dark-war-server] Could not save room ${this.id}`, error);
    }
  }

  private capturePilot(client: RoomClient): SavedRoomPilot | undefined {
    const flying = this.flyingPilots.get(client.playerId);
    if (flying && client.verifier) {
      const ship = this.flightWorld?.ships.find(
        (actor) => actor.id === client.playerId,
      );
      return { ...flying, ...(ship && { ship: structuredClone(ship) }) };
    }
    const world = this.worldOfPlayer(client.playerId);
    const player = world?.game.getPlayerById(client.playerId);
    if (!client.verifier || !world || !player) return undefined;
    return {
      verifier: client.verifier,
      player: world.game.serializePilot(player),
      address: world.address,
    };
  }

  // ── Private: world management ────────────────────────────────────────────────

  /** Get the world for a depth, generating it (player-free) on first visit. */
  private getOrCreateDepthWorld(depth: number): LevelWorld {
    return this.getOrCreateWorld(worldAddressForDepth(depth), depth);
  }

  private getOrCreateWorld(address: WorldAddress, depth: number): LevelWorld {
    const key = worldAddressKey(address);
    const existing = this.worlds.get(key);
    if (existing) return existing;

    const game = new Game({
      mode: "online",
      worldSeed: this.worldSeed,
      clock: this.clock,
    });
    game.resetToWorld(address);
    const placeholderId = game.getState().player?.id;
    if (placeholderId) game.removeNetworkPlayer(placeholderId);

    const physics = new Physics();
    physics.rebuildAll(game.getState());

    const world = new LevelWorld(address, depth, game, physics);
    this.worlds.set(key, world);
    return world;
  }

  private worldOfPlayer(playerId: string): LevelWorld | undefined {
    const location = this.playerLocation.get(playerId);
    return location ? this.worlds.get(location) : undefined;
  }

  /** Stamp the public name onto the actor so gravestones can carry it. */
  private syncDisplayName(client: RoomClient): void {
    const { playerId, name } = client;
    const player =
      this.worldOfPlayer(playerId)?.game.getPlayerById(playerId) ??
      this.flyingPilots.get(playerId)?.player;
    if (player) player.displayName = name;
  }

  private addPlayerToWorld(playerId: string, depth: number): void {
    this.placePlayerInWorld(playerId, depth);
    const client = this.clientByPlayerId(playerId);
    if (client) this.syncDisplayName(client);
  }

  private placePlayerInWorld(playerId: string, depth: number): void {
    if (this.disconnectedFlight.delete(playerId)) {
      const client = this.clientByPlayerId(playerId);
      if (client) this.resetFlightConnection(client);
      return;
    }
    const saved = this.suspendedPilots.get(playerId);
    if (saved?.ship) {
      this.flightWorld ??= createFlightSystem(this.worldSeed);
      const { ship, ...pilot } = saved;
      if (!this.flightWorld.ships.some((actor) => actor.id === ship.id))
        this.flightWorld.ships.push(ship);
      this.flyingPilots.set(playerId, pilot);
      this.suspendedPilots.delete(playerId);
      const client = this.clientByPlayerId(playerId);
      if (client) this.resetFlightConnection(client);
      return;
    }
    const world = saved
      ? this.getOrCreateWorld(
          saved.address,
          depthForWorldAddress(saved.address) ?? 0,
        )
      : this.getOrCreateDepthWorld(depth);
    if (saved) {
      world.game.resumeNetworkPlayer(saved.player);
      if (this.reservedHost === playerId) {
        // This is a live handoff, not a respawn. Keep the precise walking position.
        const actor = world.game.getPlayerById(playerId)!;
        actor.worldX = actor.prevWorldX = saved.player.worldX;
        actor.worldY = actor.prevWorldY = saved.player.worldY;
        world.game.updateFOVForPlayer(playerId);
      }
      this.suspendedPilots.delete(playerId);
    } else {
      world.game.addNetworkPlayer(playerId);
    }
    world.players.add(playerId);
    this.playerLocation.set(playerId, worldAddressKey(world.address));
    world.physics.rebuildAll(world.game.getState());
  }

  private resetFlightConnection(client: RoomClient): void {
    client.flightEpoch++;
    client.flightBaseSeq = 0;
    client.flightBaseline = [];
    client.flightKnownShots.clear();
    client.flightRockRevision = -1;
    client.knownRockIds.clear();
    client.lastFlightStatus = "";
    client.lastFlightKeyframeAt = -Infinity;
    client.flightNeedsKeyframe = false;
    client.flightStalledSince = undefined;
    client.flightInputs.clear();
    client.flightControl = FLIGHT_IDLE;
    client.flightLastApplied = 0;
    client.flightLastInputTick = 0;
  }

  private boardHull(client: RoomClient, hull: HullId): void {
    const world = this.worldOfPlayer(client.playerId);
    const player = world?.game.getPlayerById(client.playerId);
    const from = world && player && atFlightPort(world.game.getState(), player);
    if (
      !world ||
      !player ||
      !from ||
      !player.pilot?.hulls.includes(hull) ||
      cargoUnits(player) > maxCargo(hull, player.pilot.outfits?.[hull])
    )
      return;
    this.flightWorld ??= createFlightSystem(this.worldSeed);
    const ship = launchFlightShip(this.flightWorld, player.id, hull, from);
    if (!ship) {
      this.send(client.socket, {
        type: "error",
        message: "The outbound lane is busy. Try again shortly.",
      });
      return;
    }
    loadFlightHull(ship, player, from);
    const pilot = world.game.serializePilot(player);
    world.game.detachPlayer(player.id);
    world.players.delete(player.id);
    world.physics.syncEntityBodies(world.game.getState());
    this.playerLocation.delete(player.id);
    this.flyingPilots.set(player.id, {
      player: pilot,
      address: world.address,
      verifier: client.verifier ?? "",
    });
    this.resetFlightConnection(client);
  }

  private groundPilot(
    playerId: string,
    dock: FlightDockId,
    rescue = false,
  ): boolean {
    const pilot = this.flyingPilots.get(playerId);
    if (!pilot || !this.flightWorld) return false;
    const destination = FLIGHT_DOCKS[dock].address;
    const world = this.getOrCreateWorld(destination, 0);
    const state = world.game.getState();
    const entry = resolveWorldLanding(
      {
        tiles: state.tiles,
        start: state.playerStart,
        stairsUp: state.stairsUp,
        stairsDown: state.stairsDown,
        wraps: false,
      },
      { ...destination, entry: "start" },
      state.playerStart,
      (x, y) =>
        state.entities.some(
          (actor) =>
            (actor.kind === EntityKind.PLAYER ||
              actor.kind === EntityKind.MONSTER) &&
            actor.gridX === x &&
            actor.gridY === y,
        ),
    );
    if (!entry) return false;
    const [x, y] = entry;
    const ship = this.flightWorld.ships.find((actor) => actor.id === playerId);
    if (ship)
      parkFlightHull(this.flightWorld, ship, pilot.player, dock, rescue);
    const player = {
      ...pilot.player,
      worldX: (x + 0.5) * CELL_CONFIG.w,
      worldY: (y + 0.5) * CELL_CONFIG.h,
    };
    world.game.resumeNetworkPlayer(player);
    world.players.add(playerId);
    world.physics.syncEntityBodies(world.game.getState());
    this.playerLocation.set(playerId, worldAddressKey(world.address));
    this.flyingPilots.delete(playerId);
    this.flightWorld.ships = this.flightWorld.ships.filter(
      (ship) => ship.id !== playerId,
    );
    const client = this.clientByPlayerId(playerId);
    if (client) {
      this.resetFlightConnection(client);
      client.needsKeyframe = true;
    } else {
      this.disconnectedFlight.delete(playerId);
      this.suspendedPilots.set(playerId, {
        ...pilot,
        player,
        address: destination,
      });
      world.game.detachPlayer(playerId);
      world.players.delete(playerId);
      world.physics.syncEntityBodies(world.game.getState());
      this.playerLocation.delete(playerId);
    }
    return true;
  }

  private stepFlightWorld(): void {
    const world = this.flightWorld;
    const now = Date.now();
    const elapsed = now - this.flightClock;
    this.flightClock = now;
    if (!world || this.flyingPilots.size === 0) {
      this.flightDebt = 0;
      return;
    }
    const dt = FLIGHT_STEP_SECONDS * 1000;
    this.flightDebt = Math.min(8 * dt, this.flightDebt + Math.max(0, elapsed));
    const steps = Math.floor((this.flightDebt + 1e-7) / dt);
    this.flightDebt -= Math.min(this.flightDebt, steps * dt);
    const inputs = new Map<string, FlightControls>();
    for (const ship of world.ships) {
      if (ship.npc) continue;
      const recipient = this.clientByPlayerId(ship.id);
      const stalled =
        !!recipient && recipient.socket.bufferedAmount > 256 * 1024;
      if (recipient && stalled) {
        recipient.flightStalledSince ??= now;
        if (now - recipient.flightStalledSince >= 3000) {
          recipient.socket.close(1013, "Flight connection fell behind");
          this.removeClient(recipient.socket);
          continue;
        }
      } else if (recipient) recipient.flightStalledSince = undefined;
      ship.waitingForWarning =
        !!recipient && (stalled || recipient.flightBaseSeq === 0);
    }
    for (let step = 0; step < steps; step++) {
      for (const client of this.clients.values()) {
        if (!this.flyingPilots.has(client.playerId)) continue;
        const sample = client.flightInputs.get(world.tick);
        client.flightInputs.delete(world.tick);
        if (sample && sample.seq > client.flightLastApplied) {
          client.flightControl = sample;
          client.flightLastApplied = sample.seq;
          client.flightLastInputTick = world.tick;
        } else if (
          world.tick - client.flightLastInputTick >
          FLIGHT_INPUT_HOLD
        ) {
          client.flightControl = FLIGHT_IDLE;
        }
        inputs.set(client.playerId, client.flightControl);
      }
      for (const id of this.disconnectedFlight.keys())
        inputs.set(id, { ...FLIGHT_IDLE, brake: true });
      stepFlight(world, inputs);
    }
    for (const ship of world.ships) {
      const rescue = ship.vitals.armor <= 0;
      const tow = flightTowReady(world, ship);
      if ((!rescue && !tow) || !this.flyingPilots.has(ship.id)) continue;
      const dock =
        this.flyingPilots.get(ship.id)?.player.pilot?.lastDock ?? "baddlar";
      const arrived =
        this.groundPilot(ship.id, dock, rescue) ||
        (dock !== "baddlar" && this.groundPilot(ship.id, "baddlar", rescue));
      if (!arrived) continue;
      const client = this.clientByPlayerId(ship.id);
      if (client)
        this.send(client.socket, {
          type: "error",
          message: rescue
            ? "A rescue tug brought you back to port."
            : "The emergency tow delivered you to port.",
        });
    }
  }

  private publishFlight(
    client: RoomClient,
    world: FlightState,
    views: ReadonlyMap<string, FlightShip>,
  ): void {
    if (
      client.socket.readyState !== WebSocket.OPEN ||
      client.socket.bufferedAmount > 256 * 1024
    )
      return;
    const actor = views.get(client.playerId);
    if (!actor) return;
    const now = Date.now();
    if (
      client.flightNeedsKeyframe &&
      now - client.lastFlightKeyframeAt >= 500
    ) {
      client.flightNeedsKeyframe = false;
      client.lastFlightKeyframeAt = now;
      client.flightBaseSeq = 0;
      client.flightBaseline = [];
    }
    const previous = new Set(client.flightBaseline.map((ship) => ship.id));
    const distanceSquared = (x: number, y: number): number =>
      (actor.x - x) ** 2 + (actor.y - y) ** 2;
    const nearby: FlightShip[] = [];
    for (const ship of views.values()) {
      if (ship === actor || ship.vitals.armor <= 0) continue;
      const limit = ship.vitals.cloaked
        ? 95
        : previous.has(ship.id)
          ? 1700
          : 1600;
      if (distanceSquared(ship.x, ship.y) <= limit ** 2) nearby.push(ship);
    }
    if (nearby.length > 255)
      nearby.sort(
        (a, b) => distanceSquared(a.x, a.y) - distanceSquared(b.x, b.y),
      );
    const ships = [actor, ...nearby.slice(0, 255)];
    const reset = client.flightBaseSeq === 0;
    if (reset) {
      const mode: FlightMode = {
        type: "flight_mode",
        epoch: client.flightEpoch,
        actorId: actor.id,
        tick: world.tick,
        width: world.width,
        height: world.height,
        rocks: world.rocks,
      };
      this.send(client.socket, mode);
    }
    const seq = ++client.stateSeq;
    const frame = flightFrame(ships, client.flightBaseline, {
      epoch: client.flightEpoch,
      tick: world.tick,
      seq,
      baseSeq: client.flightBaseSeq,
      ack: client.flightLastApplied,
    });
    client.socket.send(encodeFlightFrame(frame));
    client.flightBaseline = ships;
    client.flightBaseSeq = seq;
    const shots = (world.projectiles ?? []).filter(
      (shot) => distanceSquared(shot.x, shot.y) <= 1750 ** 2,
    );
    const known = client.flightKnownShots;
    const next = new Set(shots.map((shot) => shot.id));
    const scanning = (actor.scanUntil ?? 0) > world.tick;
    const salvage = (world.salvage ?? [])
      .filter(
        (item) =>
          Math.hypot(item.x - actor.x, item.y - actor.y) <
          (scanning ? 1700 : 520),
      )
      .map(({ id, x, y, expires }) => ({ id, x, y, expires }));
    const status = {
      cargo: freightUnits(actor.freight) + (actor.missionFreight ?? 0),
      scanning,
      towing: actor.towAt !== undefined,
      contract: actor.contract?.kind,
      progress: actor.contract?.progress,
    };
    const signature = JSON.stringify({ salvage, status });
    const changed = signature !== client.lastFlightStatus;
    const rockRevision = world.rockRevision ?? 0;
    const rocksChanged = !reset && rockRevision !== client.flightRockRevision;
    const rockIds =
      reset || rocksChanged
        ? new Set(
            world.rocks.flatMap((rock) =>
              rock.rockId === undefined ? [] : [rock.rockId],
            ),
          )
        : client.knownRockIds;
    const clockTicks = this.clock.ticks;
    const clockDue =
      reset || clockTicks - client.lastFlightClock >= FLIGHT_CLOCK_INTERVAL;
    const objects: FlightObjects = {
      type: "flight_objects",
      epoch: client.flightEpoch,
      tick: world.tick,
      reset,
      upserts: shots.filter(
        (shot) => reset || !known.has(shot.id) || shot.type === "missile",
      ),
      removed: reset ? [] : [...known].filter((id) => !next.has(id)),
      ...(rocksChanged && {
        rocks: world.rocks.filter(
          (rock) =>
            rock.rockId !== undefined && !client.knownRockIds.has(rock.rockId),
        ),
        rockRemovals: [...client.knownRockIds].filter((id) => !rockIds.has(id)),
      }),
      ...((reset || changed) && { salvage, status }),
      ...(clockDue && { clockTicks }),
    };
    if (
      reset ||
      changed ||
      clockDue ||
      rocksChanged ||
      objects.upserts.length ||
      objects.removed.length
    )
      this.send(client.socket, objects);
    client.flightKnownShots = next;
    client.flightRockRevision = rockRevision;
    client.knownRockIds = rockIds;
    client.lastFlightStatus = signature;
    if (clockDue) client.lastFlightClock = clockTicks;
  }

  /** Move a player to another depth, carrying their stats and forcing a keyframe. */
  private migratePlayer(
    playerId: string,
    destination: WorldPortalDestination,
    mode: "descend" | "ascend" | "hole",
  ): void {
    const from = this.worldOfPlayer(playerId);
    if (!from) return;
    const fallingPlayer = from.game.getPlayerById(playerId);
    if (!fallingPlayer || fallingPlayer.hp <= 0) return;
    const toDepth = depthForWorldAddress(destination) ?? from.depth;
    const to = this.getOrCreateWorld(destination, toDepth);
    const toState = to.game.getState();
    const verticalPosition: [number, number] = [
      fallingPlayer.gridX,
      fallingPlayer.gridY,
    ];
    const position =
      mode === "hole"
        ? prepareFallLanding(
            toState.worldPlane,
            verticalPosition,
            toState.stairsUp ?? toState.playerStart,
          )
          ? verticalPosition
          : null
        : resolveWorldLanding(
            {
              tiles: toState.tiles,
              stairsUp: toState.stairsUp,
              stairsDown: toState.stairsDown,
              start: toState.playerStart,
              wraps: toState.levelKind === "outside",
            },
            destination,
            [fallingPlayer.gridX, fallingPlayer.gridY],
            (x, y) =>
              toState.entities.some(
                (entity) =>
                  entity.id !== playerId &&
                  (entity.kind === EntityKind.MONSTER ||
                    entity.kind === EntityKind.PLAYER) &&
                  entity.gridX === x &&
                  entity.gridY === y,
              ),
          );
    if (!position) return;
    const player = from.game.detachPlayer(playerId);
    if (!player) return;
    from.players.delete(playerId);
    from.physics.rebuildAll(from.game.getState());

    to.game.attachExistingPlayer(player, position, mode === "hole");
    if (mode === "hole") {
      player.fallDistance = (player.fallDistance ?? 0) + 1;
      applyFallLandingDamage(toState, player);
    }
    to.players.add(playerId);
    this.playerLocation.set(playerId, worldAddressKey(to.address));
    to.physics.rebuildAll(toState);

    const client = this.clientByPlayerId(playerId);
    if (client) client.needsKeyframe = true;
  }

  private clientByPlayerId(playerId: string): RoomClient | undefined {
    for (const client of this.clients.values()) {
      if (client.playerId === playerId) return client;
    }
    return undefined;
  }

  // ── Public API ───────────────────────────────────────────────────────────────

  public getInfo(): {
    roomId: string;
    phase: RoomPhase;
    players: LobbyPlayer[];
    version: number;
  } {
    return {
      roomId: this.id,
      phase: this.phase,
      players: this.getLobbyPlayers(),
      version: 1,
    };
  }

  public addClient(socket: WebSocket, name: string, credential?: string): void {
    const verifier =
      credential && /^[a-f0-9]{64}$/.test(credential)
        ? createHash("sha256").update(credential).digest("hex")
        : undefined;
    const savedId = verifier ? this.pilotVerifiers.get(verifier) : undefined;
    if (this.reservedHost && savedId !== this.reservedHost) {
      socket.close(1008, "Waiting for the local host.");
      return;
    }
    if (savedId && this.clientByPlayerId(savedId)) {
      socket.close(1008, "This pilot is already connected.");
      return;
    }
    const playerId = savedId ?? crypto.randomUUID();
    if (verifier) this.pilotVerifiers.set(verifier, playerId);
    const wasEmpty = this.clients.size === 0;
    const client: RoomClient = {
      socket,
      playerId,
      name,
      verifier,
      flightEpoch: 0,
      flightBaseline: [],
      flightBaseSeq: 0,
      flightKnownShots: new Set(),
      flightRockRevision: -1,
      knownRockIds: new Set(),
      lastFlightStatus: "",
      lastFlightClock: 0,
      lastFlightKeyframeAt: -Infinity,
      flightNeedsKeyframe: false,
      flightInputs: new Map(),
      flightControl: FLIGHT_IDLE,
      flightLastApplied: 0,
      flightLastInputTick: 0,
      lastProcessedSeq: 0,
      baseline: null,
      stateSeq: 0,
      baselineSeq: 0,
      lastKeyframeSeq: 0,
      needsKeyframe: true,
      lastCalloutAtMs: Number.NEGATIVE_INFINITY,
    };
    this.clients.set(socket, client);

    if (wasEmpty) {
      this.hostPlayerId = playerId;
    }

    // In lobby: track players but don't add to a world yet.
    // In playing: drop them into the entry world immediately.
    if (this.phase === "playing") {
      this.addPlayerToWorld(playerId, 0);
    }

    this.send(socket, {
      type: "welcome",
      playerId,
      roomId: this.id,
      isHost: playerId === this.hostPlayerId,
      protocolVersion: PROTOCOL_VERSION,
    });

    this.broadcastLobbyUpdate();
    this.getOrCreateDepthWorld(0).game.addStory(
      `${name} joined room ${this.id}.`,
    );
  }

  public removeClient(socket: WebSocket): void {
    const client = this.clients.get(socket);
    if (!client) return;

    const departure = this.worldOfPlayer(client.playerId)?.game;
    const rider = departure?.getPlayerById(client.playerId);
    if (departure && rider) {
      const state = departure.getState(),
        car = taurus(state);
      if (car?.seats.includes(rider.id))
        releaseRider(state, car, rider, exitPosition(state, car));
    }
    const savedPilot = this.capturePilot(client);
    const ship = savedPilot?.ship;
    if (
      !this.stopping &&
      this.flightWorld &&
      ship &&
      !ship.practice &&
      !inProtectedAirspace(ship.x, ship.y)
    ) {
      this.disconnectedFlight.set(client.playerId, this.flightWorld.tick + 240);
    } else {
      if (savedPilot) this.suspendedPilots.set(client.playerId, savedPilot);
      this.removeFlightPilot(client.playerId);
    }
    this.clients.delete(socket);

    if (this.phase === "playing") {
      const world = this.worldOfPlayer(client.playerId);
      if (world) {
        world.game.removeNetworkPlayer(client.playerId);
        world.players.delete(client.playerId);
        world.physics.rebuildAll(world.game.getState());
      }
      this.playerLocation.delete(client.playerId);
    }

    // Transfer host if needed
    if (client.playerId === this.hostPlayerId && this.clients.size > 0) {
      const nextClient = this.clients.values().next().value;
      if (nextClient) {
        this.hostPlayerId = nextClient.playerId;
      }
    }

    this.getOrCreateDepthWorld(0).game.addStory(
      `${client.name} left room ${this.id}.`,
    );

    if (this.clients.size === 0) {
      if (!this.disconnectedFlight.size) this.finishEmptyRoom();
      return;
    }

    this.broadcastLobbyUpdate();
    if (this.phase === "playing") {
      this.broadcastState();
    }
  }

  private removeFlightPilot(playerId: string): void {
    this.disconnectedFlight.delete(playerId);
    if (this.flyingPilots.delete(playerId) && this.flightWorld)
      this.flightWorld.ships = this.flightWorld.ships.filter(
        (ship) => ship.id !== playerId,
      );
  }

  private finishEmptyRoom(): void {
    if (this.tickHandle) clearInterval(this.tickHandle);
    this.tickHandle = null;
    this.phase = "lobby";
    void this.checkpoint().then(() => {
      if (this.clients.size === 0) this.closeRoom(this.id);
    });
  }

  /** Freeze room simulation and persist one consistent final revision. */
  public async shutdown(): Promise<void> {
    this.stopping = true;
    if (this.tickHandle) clearInterval(this.tickHandle);
    this.tickHandle = null;
    await this.checkpoint();
  }

  public handleMessage(socket: WebSocket, rawMessage: RawData): void {
    const client = this.clients.get(socket);
    if (!client) return;

    const text = rawMessageToString(rawMessage);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      this.send(socket, { type: "error", message: "Invalid payload." });
      return;
    }
    if (!isIncomingMessage(parsed)) {
      this.send(socket, { type: "error", message: "Invalid payload." });
      return;
    }
    const message = parsed;

    if (message.type === "set_name") {
      const cleaned = sanitizePlayerName(message.name);
      if (cleaned) client.name = cleaned;
      this.syncDisplayName(client);
      this.broadcastLobbyUpdate();
      return;
    }

    if (message.type === "start_game") {
      if (client.playerId === this.hostPlayerId && this.phase === "lobby") {
        this.startGame();
      }
      return;
    }

    if (this.phase !== "playing") return;

    if (message.type === "request_keyframe") {
      client.needsKeyframe = true;
      client.flightNeedsKeyframe = true;
      return;
    }
    if (
      ["flight_board", "velocity", "select_weapon", "inventory_swap"].includes(
        message.type,
      )
    ) {
      const surface = this.worldOfPlayer(client.playerId)?.game.getState();
      if (surface && seated(surface, client.playerId)) return;
    }
    if (message.type === "flight_board") {
      this.boardHull(client, message.hull);
      return;
    }
    if (message.type === "flight_input") {
      if (
        !this.flyingPilots.has(client.playerId) ||
        message.epoch !== client.flightEpoch ||
        !this.flightWorld
      )
        return;
      const now = this.flightWorld.tick;
      for (const sample of message.samples) {
        if (
          sample.tick >= now &&
          sample.tick <= now + FLIGHT_INPUT_WINDOW &&
          sample.seq > client.flightLastApplied &&
          !client.flightInputs.has(sample.tick)
        ) {
          client.flightInputs.set(sample.tick, sample);
        }
      }
      return;
    }
    if (message.type === "flight_land") {
      if (message.epoch !== client.flightEpoch) return;
      const ship = this.flightWorld?.ships.find(
        (actor) => actor.id === client.playerId,
      );
      if (
        ship &&
        ship.vitals.armor > 0 &&
        canDock(ship, FLIGHT_DOCKS[message.dock])
      )
        this.groundPilot(client.playerId, message.dock);
      return;
    }
    if (this.flyingPilots.has(client.playerId)) return;
    if (message.type === "request_respawn") {
      const world = this.worldOfPlayer(client.playerId);
      const player = world?.game.getPlayerById(client.playerId);
      if (!world || !player || player.hp > 0) return;
      if (world.game.respawnPlayer(client.playerId)) {
        world.physics.rebuildAll(world.game.getState());
        client.needsKeyframe = true;
      }
      return;
    }
    if (message.type === "velocity") {
      this.recordProcessedSeq(client, message.seq);
      this.applyVelocity(client.playerId, message.vx, message.vy);
      return;
    }
    if (message.type === "action") {
      if (!isNetworkAction(message.action)) {
        this.send(socket, { type: "error", message: "Invalid action." });
        return;
      }
      if (
        (message.action.type === "CAR" ||
          message.action.type === "DRIVE" ||
          message.action.type === "CRAFT" ||
          message.action.type === "BUY_HULL" ||
          message.action.type === "PORT_SERVICE" ||
          message.action.type === "EQUIPMENT" ||
          message.action.type === "DISCARD_ITEM" ||
          WORLD_EDIT_ACTIONS.has(message.action.type)) &&
        (typeof message.seq !== "number" ||
          !Number.isSafeInteger(message.seq) ||
          message.seq <= client.lastProcessedSeq)
      ) {
        return;
      }
      this.recordProcessedSeq(client, message.seq);
      this.applyAction(client.playerId, message.action);
      return;
    }
    if (message.type === "select_weapon") {
      this.applyWeaponSelection(client.playerId, message.slot);
      return;
    }
    if (message.type === "inventory_swap") {
      this.applyInventorySwap(client.playerId, message.from, message.to);
      return;
    }
    if (message.type === "new_game") {
      if (client.playerId !== this.hostPlayerId) {
        this.send(socket, {
          type: "error",
          message: "Only the host can start a new game.",
        });
        return;
      }
      this.resetRoomState();
    }
  }

  // ── Private: phase management ───────────────────────────────────────────────

  private startGame(): void {
    this.phase = "playing";

    // Drop every lobby client into the entry world.
    for (const client of this.clients.values()) {
      this.addPlayerToWorld(client.playerId, 0);
    }

    // Broadcast lobby update so clients know game started
    this.broadcastLobbyUpdate();

    // Start the tick loop
    this.flightClock = Date.now();
    this.tickHandle = setInterval(() => this.step(), SIM_DT_MS);
    this.broadcastState();
  }

  // ── Private: velocity / actions ─────────────────────────────────────────────

  private recordProcessedSeq(
    client: RoomClient,
    seq: number | undefined,
  ): void {
    const value = toFiniteNumber(seq);
    if (value !== null && value > client.lastProcessedSeq) {
      client.lastProcessedSeq = value;
    }
  }

  private applyVelocity(playerId: string, vx: number, vy: number): void {
    const world = this.worldOfPlayer(playerId);
    const player = world?.game.getPlayerById(playerId);
    if (!player || player.hp <= 0 || (player.fallDistance ?? 0) > 0) return;
    if (player.resting) {
      player.velocityX = 0;
      player.velocityY = 0;
      return;
    }
    if (world?.game.getState().conversations.has(playerId)) {
      player.velocityX = 0;
      player.velocityY = 0;
      return;
    }

    const speedLimit = 260;
    let nextVx = Number.isFinite(vx) ? vx : 0;
    let nextVy = Number.isFinite(vy) ? vy : 0;
    const speed = Math.sqrt(nextVx * nextVx + nextVy * nextVy);
    if (speed > speedLimit) {
      nextVx = (nextVx / speed) * speedLimit;
      nextVy = (nextVy / speed) * speedLimit;
    }

    player.velocityX = nextVx;
    player.velocityY = nextVy;
  }

  private applyAction(playerId: string, action: NetworkAction): void {
    const world = this.worldOfPlayer(playerId);
    if (!world) return;
    const state = world.game.getState();
    const player = world.game.getPlayerById(playerId);
    if (!player || player.hp <= 0 || (player.fallDistance ?? 0) > 0) return;
    if (
      state.conversations.has(playerId) &&
      action.type !== "DIALOGUE_CHOICE" &&
      action.type !== "DIALOGUE_LEAVE"
    ) {
      return;
    }
    if (
      player.resting &&
      action.type !== "WAIT" &&
      action.type !== "EQUIPMENT" &&
      action.type !== "DISCARD_ITEM"
    )
      return;

    const car = taurus(state);
    if (action.type === "DRIVE") {
      if (
        car &&
        car.condition &&
        !car.handingOver &&
        car.seats[0] === playerId &&
        car.generation === action.generation
      )
        car.controls = {
          throttle: action.throttle,
          steer: action.steer,
          brake: action.brake,
        };
      return;
    }
    if (action.type === "CAR") {
      if (!car) return;
      const aboard = car.seats.includes(playerId);
      if (action.operation === "exit" ? !aboard : aboard) return;
      // Socket callbacks run serially. A first driver increments the control
      // generation, but other players may have seen that same empty car.
      if (
        action.generation !== car.generation &&
        !(
          action.operation === "board" &&
          car.seats.length &&
          action.generation === car.generation - 1
        )
      )
        return;
      if (action.operation === "repair" && car.condition) return;
      if (action.operation === "board" && !car.condition) return;
      const result =
        action.operation === "reset"
          ? resetStuckCar(state)
          : interactCar(state, player);
      emitPlayerAlert(state, result, { audiencePlayerIds: [playerId] });
      return;
    }
    if (car?.seats.includes(playerId)) return;
    if (action.type === "SIGN_CLOSE") {
      world.game.clearSignView(playerId);
      return;
    }

    // Level transitions migrate only this player between worlds.
    if (action.type === "DESCEND") {
      this.tryDescend(playerId);
      return;
    }
    if (action.type === "ASCEND") {
      this.tryAscend(playerId);
      return;
    }

    const tick = state.sim.nowTick;

    if (action.type === "SPEAK") {
      if (action.kind !== "speech" && action.kind !== "thought") return;
      if (typeof action.text !== "string") return;
      const text = sanitizeWorldCalloutText(action.text);
      if (text.length === 0) return;
      const client = Array.from(this.clients.values()).find(
        (candidate) => candidate.playerId === playerId,
      );
      if (!client) return;
      const nowMs = Date.now();
      if (nowMs - client.lastCalloutAtMs < PLAYER_CALLOUT_COOLDOWN_MS) return;
      client.lastCalloutAtMs = nowMs;
      emitWorldTextCallout(state, {
        kind: action.kind,
        text,
        speakerId: playerId,
      });
      return;
    }

    if (action.type === "FIRE" || action.type === "USE_ITEM") {
      const dx = toFiniteNumber(action.dx);
      const dy = toFiniteNumber(action.dy);
      if (dx === null || dy === null) return;
      const facingAngle = toFiniteNumber(action.facingAngle);
      if (facingAngle !== null) player.facingAngle = facingAngle;
      const targetWorldX = toFiniteNumber(action.targetWorldX) ?? undefined;
      const targetWorldY = toFiniteNumber(action.targetWorldY) ?? undefined;
      enqueueCommand(
        state,
        action.type === "USE_ITEM"
          ? {
              tick,
              actorId: playerId,
              type: CommandType.USE_ITEM,
              data: { type: "USE_ITEM", dx, dy, targetWorldX, targetWorldY },
              priority: 0,
              source: "PLAYER",
            }
          : {
              tick,
              actorId: playerId,
              type: CommandType.FIRE,
              data: { type: "FIRE", dx, dy, targetWorldX, targetWorldY },
              priority: 0,
              source: "PLAYER",
            },
      );
      return;
    }

    if (action.type === "INTERACT" || action.type === "INTERACT_AT") {
      let data: Extract<CommandData, { type: "INTERACT" }>;
      if (action.type === "INTERACT_AT") {
        const { x, y, targetId } = action;
        if (!state.tiles.inBounds(x, y)) return;
        data = { type: "INTERACT", x, y, targetId, exact: true };
      } else {
        const dx = toCardinalStep(action.dx);
        const dy = toCardinalStep(action.dy);
        if (dx === null || dy === null || Math.abs(dx) + Math.abs(dy) !== 1)
          return;
        data = { type: "INTERACT", x: player.gridX + dx, y: player.gridY + dy };
      }
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType.INTERACT,
        data,
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "DIALOGUE_CHOICE") {
      if (typeof action.choiceId !== "string") return;
      const expectedRevision = toFiniteNumber(action.expectedRevision);
      if (expectedRevision === null) return;
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType.DIALOGUE_CHOICE,
        data: {
          type: "DIALOGUE_CHOICE",
          choiceId: action.choiceId,
          freeText:
            typeof action.freeText === "string" ? action.freeText : undefined,
          expectedRevision,
        },
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "DIALOGUE_LEAVE") {
      const expectedRevision = toFiniteNumber(action.expectedRevision);
      if (expectedRevision === null) return;
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType.DIALOGUE_LEAVE,
        data: { type: "DIALOGUE_LEAVE", expectedRevision },
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "EQUIPMENT" || action.type === "DISCARD_ITEM") {
      resolveCommand(state, {
        id: crypto.randomUUID(),
        tick,
        actorId: playerId,
        type:
          action.type === "EQUIPMENT"
            ? CommandType.EQUIPMENT
            : CommandType.DISCARD_ITEM,
        data: action,
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "BUY_HULL" || action.type === "PORT_SERVICE") {
      const before = JSON.stringify(player.pilot);
      resolveCommand(state, {
        id: `port:${playerId}:${tick}`,
        tick,
        actorId: playerId,
        type: CommandType[action.type],
        data: action,
        priority: 0,
        source: "PLAYER",
      });
      if (before !== JSON.stringify(player.pilot)) {
        this.nextCheckpointAt = Date.now() + 2000;
        void this.checkpoint();
      }
      return;
    }

    if (action.type === "CRAFT") {
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType.CRAFT,
        data: action,
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "REMOVE_MEMORIAL") {
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType.REMOVE_MEMORIAL,
        data: action,
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "HARVEST") {
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType.HARVEST,
        data: action,
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (
      action.type === "MINE" ||
      action.type === "PLACE_BLOCK" ||
      action.type === "SHAPE_TERRAIN" ||
      action.type === "BUILD" ||
      action.type === "DISMANTLE"
    ) {
      // Edits are authored against one plane; a player who migrated after
      // sending must not land the edit on their new plane.
      if (action.worldKey !== worldAddressKey(world.address)) return;
      const data = worldEditCommandData(action);
      enqueueCommand(state, {
        tick,
        actorId: playerId,
        type: CommandType[data.type],
        data,
        priority: 0,
        source: "PLAYER",
      });
      return;
    }

    if (action.type === "TOGGLE_GOD_MODE") {
      world.game.toggleGodMode();
      return;
    }

    const commandTypeByAction: Record<string, CommandType> = {
      WAIT: CommandType.WAIT,
      PICKUP: CommandType.PICKUP,
      RELOAD: CommandType.RELOAD,
    };
    const commandType = commandTypeByAction[action.type];
    if (!commandType) return;
    enqueueCommand(state, {
      tick,
      actorId: playerId,
      type: commandType,
      data: action as Extract<
        NetworkAction,
        { type: "WAIT" | "PICKUP" | "RELOAD" }
      >,
      priority: 0,
      source: "PLAYER",
    });
  }

  private applyWeaponSelection(playerId: string, slot: number): void {
    const world = this.worldOfPlayer(playerId);
    const player = world?.game.getPlayerById(playerId);
    if (!player || world?.game.getState().conversations.has(playerId)) return;
    // `slot` is a 0-based inventory-bar index; the weapon is whatever item sits
    // there (authoritative, so it always matches the player's real inventory).
    if (!Number.isInteger(slot) || slot < 0 || slot >= INVENTORY_BAR_SIZE)
      return;
    player.selectedBarSlot = slot;
    player.weapon = getWeaponForSlot(player.inventorySlots[slot] ?? null);
  }

  private applyInventorySwap(playerId: string, from: number, to: number): void {
    const world = this.worldOfPlayer(playerId);
    const player = world?.game.getPlayerById(playerId);
    if (!player || world?.game.getState().conversations.has(playerId)) return;
    const total = player.inventorySlots.length;
    if (!Number.isInteger(from) || !Number.isInteger(to)) return;
    if (from < 0 || from >= total || to < 0 || to >= total) return;
    swapInventorySlots(player, from, to);
    // Keep the equipped weapon consistent with whatever now sits in the bar slot.
    player.weapon = getWeaponForSlot(
      player.inventorySlots[player.selectedBarSlot] ?? null,
    );
  }

  private resetRoomState(): void {
    const clientIds = Array.from(this.clients.values()).map((c) => c.playerId);

    // Keep durable pilot progress when the host resets the generated terrain.
    const entry = worldAddressForDepth(0);
    for (const client of this.clients.values()) {
      const saved = this.capturePilot(client);
      if (saved) this.suspendedPilots.set(client.playerId, saved);
    }
    if (this.flightWorld) {
      for (const pilot of this.suspendedPilots.values())
        if (pilot.ship)
          parkFlightHull(
            this.flightWorld,
            pilot.ship,
            pilot.player,
            "baddlar",
            false,
          );
    }
    this.worlds.clear();
    this.playerLocation.clear();
    for (const playerId of this.disconnectedFlight.keys()) {
      const pilot = this.flyingPilots.get(playerId);
      const ship = this.flightWorld?.ships.find(
        (actor) => actor.id === playerId,
      );
      if (!pilot || !ship || !this.flightWorld) continue;
      parkFlightHull(this.flightWorld, ship, pilot.player, "baddlar", false);
      this.suspendedPilots.set(playerId, pilot);
    }
    this.disconnectedFlight.clear();
    this.flyingPilots.clear();
    this.flightWorld = undefined;
    for (const pilot of this.suspendedPilots.values()) delete pilot.ship;
    Object.assign(this.clock, createWorldClock());
    const entryGame = this.getOrCreateDepthWorld(0).game;
    const [spawnX, spawnY] = entryGame.getState().playerStart;
    for (const pilot of this.suspendedPilots.values()) {
      pilot.address = entry;
      pilot.player.worldX = (spawnX + 0.5) * CELL_CONFIG.w;
      pilot.player.worldY = (spawnY + 0.5) * CELL_CONFIG.h;
    }
    entryGame.addStory("New game started.");
    for (const playerId of clientIds) {
      const client = this.clientByPlayerId(playerId);
      if (client) this.resetFlightConnection(client);
      this.addPlayerToWorld(playerId, 0);
    }

    this.checkpoint();
    for (const client of this.clients.values()) client.needsKeyframe = true;
    this.broadcastState();
  }

  // ── Private: level transitions ───────────────────────────────────────────────

  private tileUnderPlayer(
    world: LevelWorld,
    playerId: string,
  ): TileType | null {
    const player = world.game.getPlayerById(playerId);
    if (!player) return null;
    return world.game.getState().tiles.getTile(player.gridX, player.gridY);
  }

  private tryTransition(
    playerId: string,
    expectedTile: TileType,
    direction: "descend" | "ascend",
  ): void {
    const world = this.worldOfPlayer(playerId);
    if (!world) return;
    const state = world.game.getState();
    const player = world.game.getPlayerById(playerId);
    if (!player) return;
    const portal = portalAt(
      state.portals,
      world.address,
      player.gridX,
      player.gridY,
    );
    if (!portal || this.tileUnderPlayer(world, playerId) !== expectedTile)
      return;
    this.migratePlayer(playerId, portal.destination, direction);
  }

  private tryDescend(playerId: string): void {
    this.tryTransition(playerId, TileType.STAIRS_DOWN, "descend");
  }

  private tryAscend(playerId: string): void {
    this.tryTransition(playerId, TileType.STAIRS_UP, "ascend");
  }

  /** After a world steps, drop any player standing on a hole to the next depth. */
  private handleHoleFalls(world: LevelWorld, processed: Set<string>): void {
    const state = world.game.getState();
    for (const playerId of [...world.players]) {
      if (processed.has(playerId)) continue;
      const player = world.game.getPlayerById(playerId);
      if (
        !player ||
        state.tiles.getTile(player.gridX, player.gridY) !== TileType.HOLE
      )
        continue;
      processed.add(playerId);
      this.migratePlayer(
        playerId,
        holeDestinationFor(state, [player.gridX, player.gridY]),
        "hole",
      );
    }
  }

  // ── Private: game loop ──────────────────────────────────────────────────────

  private step(): void {
    if (this.reservedHost) return;
    if (this.clients.size === 0 && this.disconnectedFlight.size === 0) return;

    const started = this.onTiming ? performance.now() : 0;
    // Advance once per room step, so neither the number of players, the number
    // of active planes nor one plane resting can change the shared date.
    advanceWorldClock(this.clock, SIM_DT_MS * ONLINE_TIME_SCALE);
    // Simulate every world that currently has players; freeze empty ones.
    for (const world of this.worlds.values()) {
      if (world.players.size > 0) this.stepWorld(world);
    }
    // Resolve hole falls after stepping (migrates players between worlds).
    const flightStart = this.onTiming ? performance.now() : 0;
    this.stepFlightWorld();
    const flightMs = this.onTiming ? performance.now() - flightStart : 0;
    for (const [id, until] of this.disconnectedFlight) {
      if (!this.flightWorld || this.flightWorld.tick < until) continue;
      const pilot = this.flyingPilots.get(id);
      const ship = this.flightWorld.ships.find((actor) => actor.id === id);
      if (pilot && ship) this.suspendedPilots.set(id, { ...pilot, ship });
      this.removeFlightPilot(id);
    }
    if (!this.clients.size && !this.disconnectedFlight.size) {
      this.finishEmptyRoom();
      return;
    }
    const fallingPlayers = new Set<string>();
    for (const world of [...this.worlds.values()]) {
      if (world.players.size > 0) this.handleHoleFalls(world, fallingPlayers);
    }
    if (this.saveDirectory && Date.now() >= this.nextCheckpointAt) {
      this.nextCheckpointAt = Date.now() + 2000;
      this.checkpoint();
    }
    const publishStart = this.onTiming ? performance.now() : 0;
    this.broadcastState();
    if (this.onTiming) {
      const end = performance.now();
      this.onTiming({
        room: this.id,
        cycleMs: end - started,
        flightMs,
        publishMs: end - publishStart,
        maxQueuedBytes: [...this.clients.values()].reduce(
          (max, client) => Math.max(max, client.socket.bufferedAmount),
          0,
        ),
        ships: this.flightWorld?.ships.length ?? 0,
        projectiles: this.flightWorld?.projectiles?.length ?? 0,
      });
    }
  }

  private stepWorld(world: LevelWorld): void {
    const { game, physics } = world;
    const state = game.getState();
    const dt = SIM_DT_MS / 1000;
    state.sim.mode = "REALTIME";

    // Multiplayer stays at its normal shared pace until every living player on
    // this plane is resting. Rest then accelerates the whole shared plane.
    const timeScale = areAllLivingPlayersResting(state)
      ? REST_TIME_SCALE
      : ONLINE_TIME_SCALE;
    state.sim.timeScale = timeScale;
    state.sim.targetTimeScale = timeScale;
    const scaledDt = dt * timeScale;

    taurus(state)?.advanceInput(dt);
    physics.updatePhysics(state, scaledDt);
    physics.updateBullets(state, scaledDt);
    physics.updateExplosives(state);

    if (state.mapDirty) {
      state.mapDirty = false;
      physics.initializeMap(state.tiles);
    }

    state.sim.accumulatorMs += scaledDt * 1000;
    while (state.sim.accumulatorMs >= SIM_DT_MS) {
      stepSimulationTick(state);
      state.sim.accumulatorMs -= SIM_DT_MS;

      if (state.changedTiles && state.changedTiles.size > 0) {
        for (const tileIndex of state.changedTiles) {
          const x = tileIndex % state.mapWidth;
          const y = Math.floor(tileIndex / state.mapWidth);
          physics.updateTile(state.tiles, x, y);
        }
        state.changedTiles.clear();
      }

      // Per-player level transitions are handled by the room, not the shared
      // descend/ascend flags — clear them so a single Game never warps the party.
      state.shouldDescend = false;
      state.shouldAscend = false;

      for (const player of state.players) {
        if (player.hp <= 0) {
          player.velocityX = 0;
          player.velocityY = 0;
        }
      }
    }

    for (const player of state.players) {
      if (player.kind === EntityKind.PLAYER && player.hp > 0) {
        game.updateFOVForPlayer(player.id);
      }
    }
  }

  // ── Private: broadcasts ─────────────────────────────────────────────────────

  private getLobbyPlayers(): LobbyPlayer[] {
    return Array.from(this.clients.values()).map((c) => ({
      id: c.playerId,
      name: c.name,
      isHost: c.playerId === this.hostPlayerId,
    }));
  }

  private broadcastLobbyUpdate(): void {
    const msg = {
      type: "lobby_update",
      players: this.getLobbyPlayers(),
      roomId: this.id,
      phase: this.phase,
    };
    for (const client of this.clients.values()) {
      this.send(client.socket, msg);
    }
  }

  private broadcastState(): void {
    // Share one immutable observation set across recipient baselines this cycle.
    const flight = this.flightWorld;
    const views =
      flight && this.flyingPilots.size > 0
        ? new Map(
            flight.ships.map((ship) => [
              ship.id,
              { ...ship, vitals: { ...ship.vitals } },
            ]),
          )
        : undefined;
    for (const client of this.clients.values()) {
      if (flight && views && this.flyingPilots.has(client.playerId)) {
        this.publishFlight(client, flight, views);
        continue;
      }
      const world = this.worldOfPlayer(client.playerId);
      if (!world) continue;
      const next = world.game.serializeForPlayer(client.playerId);
      const seq = ++client.stateSeq;

      const mustKeyframe =
        client.needsKeyframe ||
        client.baseline === null ||
        requiresKeyframe(client.baseline, next) ||
        seq - client.lastKeyframeSeq >= KEYFRAME_INTERVAL;

      if (mustKeyframe) {
        this.send(client.socket, {
          type: "state_full",
          state: next,
          seq,
          ackSeq: client.lastProcessedSeq,
        });
        client.lastKeyframeSeq = seq;
        client.needsKeyframe = false;
      } else {
        const delta = computeStateDelta(
          client.baseline!,
          next,
          seq,
          client.baselineSeq,
        );
        this.send(client.socket, {
          type: "state_delta",
          delta,
          ackSeq: client.lastProcessedSeq,
        });
      }

      client.baseline = next;
      client.baselineSeq = seq;
    }
    // Ephemeral presentation is consumed per broadcast; clear each active queue.
    for (const world of this.worlds.values()) {
      if (world.players.size > 0) {
        world.game.getState().pendingSounds.length = 0;
        world.game.getState().pendingAlerts.length = 0;
        world.game.getState().pendingCallouts.length = 0;
      }
    }
  }

  private send(socket: WebSocket, payload: unknown): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(payload));
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────────

function rawMessageToString(rawMessage: RawData): string {
  if (typeof rawMessage === "string") return rawMessage;
  if (Array.isArray(rawMessage))
    return Buffer.concat(rawMessage).toString("utf8");
  if (rawMessage instanceof ArrayBuffer)
    return Buffer.from(rawMessage).toString("utf8");
  return rawMessage.toString("utf8");
}

function parsePort(argv: string[]): number {
  const portArg = argv.find((arg) => arg.startsWith("--port="));
  if (portArg) {
    const parsed = Number(portArg.split("=")[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const envPort = Number(process.env.PORT);
  if (Number.isFinite(envPort) && envPort > 0) return envPort;
  return 7777;
}

function sanitizeRoomId(roomId: string | null): string {
  const fallback = "default";
  if (!roomId) return fallback;
  const normalized = roomId.trim().toLowerCase();
  return normalized.replace(/[^a-z0-9_-]/g, "").slice(0, 64) || fallback;
}

function sanitizePlayerName(name: string | null | undefined): string {
  if (!name) return "Player";
  const cleaned = name.trim().slice(0, 24);
  return cleaned || "Player";
}

// ─── Server factory ────────────────────────────────────────────────────────────

/**
 * Response headers for the two unauthenticated informational endpoints.
 *
 * No `Access-Control-Allow-Origin` unless `CORS_ORIGIN` is set. These
 * endpoints need no cross-origin reader in this repository — nothing fetches
 * them; LAN discovery is UDP — and a wildcard let any page the host happened
 * to visit read the room ids and lobby player names off a server on their own
 * network. Set `CORS_ORIGIN` to the exact origin if a web client ever needs
 * them.
 */
function jsonHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (process.env.CORS_ORIGIN) {
    headers["Access-Control-Allow-Origin"] = process.env.CORS_ORIGIN;
  }
  return headers;
}

interface StartedServer {
  confirmImport(): Promise<boolean>;
  close(): Promise<void>;
  port: number;
}

export function startMultiplayerServer(
  port: number,
  saveDirectory?: string,
  onTiming?: (sample: RoomTiming) => void,
  transfer?: OfflineRoom,
): Promise<StartedServer> {
  Sound.setEnabled(false);

  const rooms = new Map<string, RoomSession>();

  if (transfer) {
    rooms.set(
      "default",
      new RoomSession(
        "default",
        (id) => rooms.delete(id),
        saveDirectory,
        onTiming,
        transfer,
      ),
    );
  }
  const httpServer = createServer(
    (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? "/", `http://localhost:${port}`);

      if (url.pathname === "/info") {
        const roomId = sanitizeRoomId(url.searchParams.get("room"));
        const room = rooms.get(roomId);
        res.writeHead(200, jsonHeaders());
        res.end(
          JSON.stringify(
            room?.getInfo() ?? {
              roomId,
              phase: "lobby",
              players: [],
              version: 1,
            },
          ),
        );
        return;
      }

      if (url.pathname === "/rooms") {
        const list = Array.from(rooms.entries()).map(([id, room]) => ({
          ...room.getInfo(),
          roomId: id,
        }));
        res.writeHead(200, jsonHeaders());
        res.end(JSON.stringify(list));
        return;
      }

      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Dark War multiplayer server is running.\n");
    },
  );

  const wss = new WebSocketServer({ server: httpServer });

  const responsive = new Set<WebSocket>();
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!responsive.delete(socket)) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) socket.ping();
    }
  }, 15_000);
  heartbeat.unref();
  wss.on("close", () => clearInterval(heartbeat));

  wss.on("connection", (socket: WebSocket, request: IncomingMessage) => {
    responsive.add(socket);
    socket.on("pong", () => responsive.add(socket));
    socket.once("close", () => responsive.delete(socket));
    const url = new URL(request.url ?? "/", `http://localhost:${port}`);
    const roomId = sanitizeRoomId(url.searchParams.get("room"));
    const playerName = sanitizePlayerName(url.searchParams.get("name"));

    let room = rooms.get(roomId);
    if (!room) {
      try {
        room = new RoomSession(
          roomId,
          (closedRoomId) => rooms.delete(closedRoomId),
          saveDirectory,
          onTiming,
        );
      } catch (error) {
        console.error(`[dark-war-server] Could not load room ${roomId}`, error);
        socket.close(1011, "Room checkpoint failed to load");
        return;
      }
      rooms.set(roomId, room);
    }

    const credentials = request.headers["sec-websocket-protocol"];
    const credential = credentials
      ?.split(",")
      .map((value) => value.trim())
      .find((value) => value.startsWith("pilot."))
      ?.slice(6);
    room.addClient(socket, playerName, credential);

    socket.on("message", (rawMessage) =>
      room?.handleMessage(socket, rawMessage),
    );
    socket.on("close", () => room?.removeClient(socket));
    socket.on("error", () => room?.removeClient(socket));
  });

  return new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, () => {
      const address = httpServer.address();
      const actualPort =
        typeof address === "object" && address ? address.port : port;
      console.log(
        `[dark-war-server] Listening on ws://localhost:${actualPort}`,
      );
      resolve({
        port: actualPort,
        async confirmImport(): Promise<boolean> {
          return (await rooms.get("default")?.confirmImport()) ?? false;
        },
        async close(): Promise<void> {
          await Promise.all([...rooms.values()].map((room) => room.shutdown()));
          return new Promise((res) => {
            for (const client of wss.clients) client.terminate();
            wss.close(() => httpServer.close(() => res()));
          });
        },
      });
    });
  });
}

// ─── CLI entry point ───────────────────────────────────────────────────────────

if (require.main === module) {
  const port = parsePort(process.argv.slice(2));
  const saveDirectory =
    process.env.DARK_WAR_ROOM_SAVES ??
    join(process.cwd(), ".dark-war-room-saves");
  const started = process.argv.includes("--from-offline")
    ? new Promise<OfflineRoom>((resolve) =>
        process.once("message", resolve),
      ).then((transfer) =>
        startMultiplayerServer(port, saveDirectory, undefined, transfer),
      )
    : startMultiplayerServer(port, saveDirectory);
  const shutdown = (): void => {
    void started.then((server) => server.close()).then(() => process.exit(0));
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  started
    .then(() => {
      console.log(`[dark-war-server] Ready on port ${port}`);
    })
    .catch((err) => {
      console.error("[dark-war-server] Failed to start:", err);
      process.exit(1);
    });

  // IPC from parent process (when forked by Electron main)
  process.on("message", (msg: unknown) => {
    if (msg === "confirm-import") {
      void started
        .then((server) => server.confirmImport())
        .then((ok) => process.send?.({ type: "imported", ok }));
    }
    if (
      typeof msg === "object" &&
      msg !== null &&
      (msg as Record<string, unknown>).type === "shutdown"
    ) {
      shutdown();
    }
  });
}
