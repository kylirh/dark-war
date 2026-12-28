import type { FlightDockId, HullId } from "../engine/flight/flight-content";
import type { FlightShip } from "../engine/flight/flight-world";
import type {
  FlightInputSample,
  FlightMode,
  FlightObjects,
} from "./flight-input";
import { decodeFlightFrame, FlightFrame } from "./flight-snapshot";
import { SerializedState } from "../engine/types";
import { NetworkAction, PROTOCOL_VERSION } from "./protocol";
import {
  currentPageProtocol,
  insecureAddressMessage,
  isBlockedMixedContent,
} from "./server-address";
import { StateDelta, applyStateDelta } from "./state-delta";

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
}

export interface LobbyUpdate {
  players: LobbyPlayer[];
  roomId: string;
  phase: "lobby" | "playing";
}

/** Runtime shape check for one wire-supplied lobby entry. */
function isLobbyPlayer(value: unknown): value is LobbyPlayer {
  if (value === null || typeof value !== "object") return false;
  const player = value as Partial<LobbyPlayer>;
  return (
    typeof player.id === "string" &&
    typeof player.name === "string" &&
    typeof player.isHost === "boolean"
  );
}

function validFlightRocks(rocks: unknown): boolean {
  return (
    Array.isArray(rocks) &&
    rocks.length <= 1024 &&
    rocks.every(
      (rock) =>
        rock &&
        Number.isFinite(rock.x) &&
        Number.isFinite(rock.y) &&
        Number.isFinite(rock.radius) &&
        rock.radius > 0 &&
        rock.radius < 1000,
    )
  );
}

type ServerMessage =
  | {
      type: "welcome";
      playerId: string;
      roomId: string;
      isHost: boolean;
      protocolVersion?: number;
    }
  | {
      type: "lobby_update";
      players: LobbyPlayer[];
      roomId: string;
      phase: "lobby" | "playing";
    }
  | { type: "state_full"; state: SerializedState; seq: number; ackSeq?: number }
  | { type: "state_delta"; delta: StateDelta; ackSeq?: number }
  | FlightMode
  | FlightObjects
  | { type: "error"; message: string };

export class MultiplayerClient {
  private socket: WebSocket | null = null;
  private readonly serverUrl: string;
  private readonly roomId: string;
  private readonly playerName: string;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private shouldReconnect = true;
  private localPlayerId: string | null = null;
  private isHost = false;
  // Monotonic id stamped on every input so the server can tell us which of
  // our inputs it has processed (drives client-side reconciliation).
  private inputSeq = 0;
  // Highest input seq the server has acknowledged in a state message.
  private lastAckedSeq = 0;
  // Last full state reconstructed from the server, used as the baseline that
  // incoming deltas are applied onto. Null until the first keyframe arrives.
  private stateBaseline: SerializedState | null = null;
  private baselineSeq = 0;

  private flightMode?: FlightMode;
  private flightBaseSeq = 0;
  private flightKeyframeRequested = false;
  private onFlightObjectsCallback?: (message: FlightObjects) => void;
  private flightActors = new Map<string, FlightShip>();
  private onFlightCallback?: (
    mode: FlightMode,
    frame: FlightFrame,
    visible: FlightShip[],
  ) => void;

  /** Receive a reconstructed flight view from the ordered binary stream. */
  public onFlight(
    callback: (
      mode: FlightMode,
      frame: FlightFrame,
      visible: FlightShip[],
    ) => void,
  ): void {
    this.onFlightCallback = callback;
  }

  public onFlightObjects(callback: (message: FlightObjects) => void): void {
    this.onFlightObjectsCallback = callback;
  }

  public boardHull(hull: HullId): void {
    this.send({ type: "flight_board", hull });
  }

  public sendFlightInputs(
    epoch: number,
    samples: readonly FlightInputSample[],
  ): void {
    this.send({ type: "flight_input", epoch, samples });
  }

  public landFlight(epoch: number, dock: FlightDockId): void {
    this.send({ type: "flight_land", epoch, dock });
  }

  private resetFlight(mode?: FlightMode): void {
    this.flightMode = mode;
    this.flightBaseSeq = 0;
    this.flightActors.clear();
    this.flightKeyframeRequested = false;
  }

  private handleFlightFrame(buffer: ArrayBuffer): void {
    const mode = this.flightMode;
    const frame = decodeFlightFrame(buffer);
    if (!mode || frame?.epoch !== mode.epoch) return;
    if (frame.baseSeq !== this.flightBaseSeq && frame.baseSeq !== 0) {
      if (!this.flightKeyframeRequested) {
        this.flightKeyframeRequested = true;
        this.requestKeyframe();
      }
      return;
    }
    if (frame.baseSeq === 0) {
      this.flightActors.clear();
      this.flightKeyframeRequested = false;
    }
    for (const id of frame.removed) this.flightActors.delete(id);
    for (const actor of frame.upserts) this.flightActors.set(actor.id, actor);
    this.flightBaseSeq = frame.seq;
    this.onFlightCallback?.(mode, frame, [...this.flightActors.values()]);
  }

  private onStateCallback?: (state: SerializedState, keyframe: boolean) => void;
  private onConnectedCallback?: (
    playerId: string,
    roomId: string,
    isHost: boolean,
  ) => void;
  private onDisconnectedCallback?: (retrying: boolean) => void;
  private onErrorCallback?: (message: string) => void;
  private onLobbyUpdateCallback?: (update: LobbyUpdate) => void;

  constructor(serverUrl: string, roomId: string, playerName: string) {
    this.serverUrl = serverUrl;
    this.roomId = roomId;
    this.playerName = playerName;
  }

  public connect(): void {
    if (this.socket) return;
    this.shouldReconnect = true;

    let url: URL;
    try {
      url = new URL(this.serverUrl);
    } catch {
      this.onErrorCallback?.(`Invalid server URL: ${this.serverUrl}`);
      return;
    }

    if (isBlockedMixedContent(url, currentPageProtocol())) {
      this.onErrorCallback?.(insecureAddressMessage(url));
      return;
    }

    url.searchParams.set("room", this.roomId);
    url.searchParams.set("name", this.playerName);
    const credential = this.resumeCredential(url);
    try {
      this.socket = credential
        ? new WebSocket(url.toString(), [`pilot.${credential}`])
        : new WebSocket(url.toString());
    } catch {
      // Browsers throw synchronously for addresses the page may not open.
      this.onErrorCallback?.(
        currentPageProtocol() === "https:" && url.protocol === "ws:"
          ? insecureAddressMessage(url)
          : `Invalid server URL: ${this.serverUrl}`,
      );
      return;
    }

    this.socket.binaryType = "arraybuffer";
    this.socket.addEventListener("open", () => {
      this.reconnectAttempts = 0;
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
    });

    this.socket.addEventListener("message", (event) => {
      this.handleMessage(event.data);
    });

    this.socket.addEventListener("close", (event) => {
      this.socket = null;
      this.localPlayerId = null;
      this.isHost = false;
      if (event.code === 1008) this.shouldReconnect = false;
      this.onDisconnectedCallback?.(this.shouldReconnect);
      if (event.code === 1008) {
        this.onErrorCallback?.(
          event.reason || "This pilot connection was rejected.",
        );
      }
      this.scheduleReconnect();
    });

    this.socket.addEventListener("error", () => {
      this.onErrorCallback?.(`Connection error (${this.serverUrl}).`);
    });
  }

  /** Reserve this desktop's pilot before the embedded server accepts connections. */
  public localHostCredential(): string | undefined {
    const url = new URL(this.serverUrl);
    return url.hostname === "127.0.0.1"
      ? this.resumeCredential(url)
      : undefined;
  }

  private resumeCredential(url: URL): string | undefined {
    if (typeof window === "undefined") return undefined;
    try {
      const room = this.roomId.trim().toLowerCase();
      const key = `dark-war.pilot:${url.origin}${url.pathname}:${room}`;
      const existing = localStorage.getItem(key);
      if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const credential = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      localStorage.setItem(key, credential);
      return credential;
    } catch {
      return undefined;
    }
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (!this.socket) return;
    this.socket.close();
    this.socket = null;
  }

  public getLocalPlayerId(): string | null {
    return this.localPlayerId;
  }

  public getIsHost(): boolean {
    return this.isHost;
  }

  public isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  // ── Callbacks ────────────────────────────────────────────────────────────────

  public onState(
    callback: (state: SerializedState, keyframe: boolean) => void,
  ): void {
    this.onStateCallback = callback;
  }

  public onConnected(
    callback: (playerId: string, roomId: string, isHost: boolean) => void,
  ): void {
    this.onConnectedCallback = callback;
  }

  /** Called on every lost or refused connection, saying if a retry follows. */
  public onDisconnected(callback: (retrying: boolean) => void): void {
    this.onDisconnectedCallback = callback;
  }

  public onError(callback: (message: string) => void): void {
    this.onErrorCallback = callback;
  }

  public onLobbyUpdate(callback: (update: LobbyUpdate) => void): void {
    this.onLobbyUpdateCallback = callback;
  }

  // ── Send actions ─────────────────────────────────────────────────────────────

  /**
   * Send a velocity update. Returns the input seq stamped on it so the caller
   * can record it in its prediction buffer for later reconciliation.
   */
  public sendVelocity(vx: number, vy: number): number {
    const seq = ++this.inputSeq;
    this.send({
      type: "velocity",
      vx: Number.isFinite(vx) ? vx : 0,
      vy: Number.isFinite(vy) ? vy : 0,
      seq,
    });
    return seq;
  }

  /** Send a player action. Returns the input seq stamped on it. */
  public sendAction(action: NetworkAction): number {
    const seq = ++this.inputSeq;
    this.send({ type: "action", action, seq });
    return seq;
  }

  /** Highest input seq the server has acknowledged processing. */
  public getLastAckedSeq(): number {
    return this.lastAckedSeq;
  }

  public selectWeapon(slot: number): void {
    this.send({ type: "select_weapon", slot });
  }

  public swapInventory(from: number, to: number): void {
    this.send({ type: "inventory_swap", from, to });
  }

  public requestNewGame(): void {
    this.send({ type: "new_game" });
  }

  /** Ask the authoritative server to respawn this player if they are dead. */
  public requestRespawn(): void {
    this.send({ type: "request_respawn" });
  }

  public requestStartGame(): void {
    this.send({ type: "start_game" });
  }

  public setName(name: string): void {
    this.send({ type: "set_name", name });
  }

  // ── Private ──────────────────────────────────────────────────────────────────

  private send(payload: unknown): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(payload));
  }

  private applyAck(ackSeq: number | undefined): void {
    if (typeof ackSeq === "number" && ackSeq > this.lastAckedSeq) {
      this.lastAckedSeq = ackSeq;
    }
  }

  private requestKeyframe(): void {
    this.send({ type: "request_keyframe" });
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect || this.reconnectTimer !== null) return;
    this.reconnectAttempts += 1;
    const delayMs = Math.min(5000, 500 * this.reconnectAttempts);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.onErrorCallback?.("Reconnecting to multiplayer server...");
      this.connect();
    }, delayMs);
  }

  private handleMessage(rawData: unknown): void {
    if (rawData instanceof ArrayBuffer) {
      this.handleFlightFrame(rawData);
      return;
    }
    const text =
      typeof rawData === "string"
        ? rawData
        : rawData instanceof ArrayBuffer
          ? new TextDecoder().decode(rawData)
          : "";
    if (!text) return;

    let message: ServerMessage;
    try {
      message = JSON.parse(text) as ServerMessage;
    } catch {
      return;
    }

    if (message.type === "welcome") {
      if (
        typeof message.playerId !== "string" ||
        typeof message.roomId !== "string"
      )
        return;
      if (
        typeof message.protocolVersion === "number" &&
        message.protocolVersion !== PROTOCOL_VERSION
      ) {
        // Incompatible build — stop trying to play rather than desync silently.
        this.shouldReconnect = false;
        this.onErrorCallback?.(
          `Incompatible server (protocol v${message.protocolVersion}, expected v${PROTOCOL_VERSION}). Update the game.`,
        );
        this.disconnect();
        return;
      }
      this.localPlayerId = message.playerId;
      this.isHost = message.isHost;
      this.inputSeq = 0;
      this.lastAckedSeq = 0;
      this.stateBaseline = null;
      this.baselineSeq = 0;
      this.resetFlight();
      this.onConnectedCallback?.(
        message.playerId,
        message.roomId,
        message.isHost,
      );
      return;
    }

    if (message.type === "lobby_update") {
      if (!Array.isArray(message.players) || typeof message.roomId !== "string")
        return;
      // The entries themselves are untrusted: the client can be pointed at any
      // address, so nothing guarantees the sender ran them through
      // sanitizePlayerName. Every sibling case here drops a payload whose
      // fields are the wrong type, and the lobby list is interpolated straight
      // into the menu's innerHTML, so a malformed entry must not reach the UI.
      if (!message.players.every(isLobbyPlayer)) return;
      this.onLobbyUpdateCallback?.({
        players: message.players,
        roomId: message.roomId,
        phase: message.phase,
      });
      return;
    }

    if (message.type === "flight_mode") {
      if (
        typeof message.actorId !== "string" ||
        !Number.isSafeInteger(message.epoch) ||
        !Number.isSafeInteger(message.tick) ||
        !Number.isFinite(message.width) ||
        !Number.isFinite(message.height) ||
        message.width <= 30 ||
        message.height <= 30 ||
        !validFlightRocks(message.rocks)
      )
        return;
      this.resetFlight(message);
      return;
    }
    if (message.type === "flight_objects") {
      if (
        message.epoch !== this.flightMode?.epoch ||
        !Number.isSafeInteger(message.tick) ||
        (message.rocks !== undefined &&
          (!validFlightRocks(message.rocks) ||
            !Array.isArray(message.rockRemovals) ||
            message.rockRemovals.length > 1024 ||
            message.rockRemovals.some((id) => !Number.isSafeInteger(id)))) ||
        (message.salvage !== undefined &&
          (!Array.isArray(message.salvage) ||
            message.salvage.length > 128 ||
            message.salvage.some(
              (item) =>
                !item ||
                ![item.id, item.x, item.y, item.expires].every(Number.isFinite),
            ))) ||
        (message.status !== undefined &&
          (message.status === null ||
            !Number.isFinite(message.status.cargo) ||
            typeof message.status.scanning !== "boolean" ||
            typeof message.status.towing !== "boolean")) ||
        !Array.isArray(message.upserts) ||
        message.upserts.length > 1024 ||
        !Array.isArray(message.removed) ||
        message.removed.length > 1024 ||
        message.removed.some((id) => !Number.isSafeInteger(id)) ||
        message.upserts.some(
          (shot) =>
            !shot ||
            !["bullet", "missile", "mine", "plasma"].includes(shot.type) ||
            !Number.isSafeInteger(shot.id) ||
            !Number.isSafeInteger(shot.expires) ||
            ![shot.x, shot.y, shot.vx, shot.vy].every(Number.isFinite),
        )
      )
        return;
      this.onFlightObjectsCallback?.(message);
      return;
    }
    if (message.type === "state_full") {
      if (message.state == null || typeof message.state !== "object") return;
      this.resetFlight();
      this.applyAck(message.ackSeq);
      this.stateBaseline = message.state;
      this.baselineSeq = message.seq;
      this.onStateCallback?.(message.state, true);
      return;
    }

    if (message.type === "state_delta") {
      if (this.flightMode) return;
      if (message.delta == null || typeof message.delta !== "object") return;
      this.applyAck(message.ackSeq);
      // A delta is only valid on top of the baseline it was computed against.
      // If we don't have that exact baseline, ask for a fresh keyframe and
      // drop this delta rather than corrupt our state.
      if (
        this.stateBaseline === null ||
        message.delta.baseSeq !== this.baselineSeq
      ) {
        this.requestKeyframe();
        return;
      }
      const reconstructed = applyStateDelta(this.stateBaseline, message.delta);
      this.stateBaseline = reconstructed;
      this.baselineSeq = message.delta.seq;
      this.onStateCallback?.(reconstructed, false);
      return;
    }

    if (message.type === "error") {
      if (typeof message.message !== "string") return;
      this.onErrorCallback?.(message.message);
    }
  }
}
