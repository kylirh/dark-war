/** Gravestones replicate, stay owner-only, and survive a room restart. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import { WorldAddress } from "../src/engine/core/world-space";
import { pushEvent } from "../src/engine/systems/simulation/sim-helpers";
import { EntityKind, EventType, SerializedState } from "../src/engine/types";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import { applyStateDelta, StateDelta } from "../src/net/state-delta";
import { RoomSession } from "./multiplayer-server";

class Client {
  public state?: SerializedState;
  private seq = 0;
  public readonly socket = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    close: (): void => {},
    send: (raw: string): void => {
      const packet = JSON.parse(raw) as {
        type: string;
        state?: SerializedState;
        delta?: StateDelta;
      };
      if (packet.type === "state_full") this.state = packet.state;
      if (packet.type === "state_delta" && this.state && packet.delta)
        this.state = applyStateDelta(this.state, packet.delta);
    },
  } as unknown as WebSocket;

  constructor(
    private readonly room: RoomSession,
    name: string,
    credential: string,
  ) {
    room.addClient(this.socket, name, credential.repeat(64));
  }

  send(message: object): void {
    this.room.handleMessage(this.socket, Buffer.from(JSON.stringify(message)));
  }

  act(action: object): void {
    this.send({ type: "action", seq: ++this.seq, action });
    vi.advanceTimersByTime(200);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shares a named stone and lets only its owner remove it after a restart", async () => {
  vi.useFakeTimers();
  const directory = mkdtempSync(join(tmpdir(), "dark-war-memorial-"));
  const reset = Game.prototype.resetToWorld;
  let surface: Game | undefined;
  vi.spyOn(Game.prototype, "resetToWorld").mockImplementation(function (
    this: Game,
    address: WorldAddress,
  ): void {
    reset.call(this, address);
    if (address.spaceId === "outside") surface = this;
  });
  const beside = (client: Client, x: number, y: number): void => {
    const state = surface!.getState();
    state.entityManager.destroyWhere(({ kind }) => kind !== EntityKind.PLAYER);
    setPositionFromGrid(
      surface!.getPlayerById(client.state!.player.id)!,
      x + 1,
      y,
    );
    vi.advanceTimersByTime(200);
  };

  try {
    const room = new RoomSession("graves", () => {}, directory);
    const host = new Client(room, "Ada", "a");
    host.send({ type: "start_game" });
    const guest = new Client(room, "Bo", "b");
    vi.advanceTimersByTime(200);
    const state = surface!.getState();
    const ada = surface!.getPlayerById(host.state!.player.id)!;
    const bo = guest.state!.player.id;
    // Die on open ground clear of the authored signs and doors.
    const x = ada.gridX;
    const y = ada.gridY;
    pushEvent(state, {
      type: EventType.DAMAGE,
      data: { type: "DAMAGE", targetId: ada.id, amount: 999, sourceId: bo },
    });
    vi.advanceTimersByTime(200);

    const stones = state.memorials.map((stone) => ({ ...stone }));
    expect(stones).toMatchObject([
      { name: "Ada", cause: "Felled by Bo", playerId: ada.id, x, y },
    ]);
    expect(host.state!.memorials).toEqual(stones);
    expect(guest.state!.memorials).toEqual(stones);

    host.send({ type: "request_respawn" });
    beside(host, x, y);
    beside(guest, x, y);
    host.act({ type: "INTERACT_AT", x, y });
    guest.act({ type: "INTERACT_AT", x, y });
    expect(host.state!.activeSign?.memorial?.entries[0].owned).toBe(true);
    expect(guest.state!.activeSign?.memorial?.entries[0].owned).toBe(false);
    guest.act({ type: "REMOVE_MEMORIAL", memorialId: stones[0].id });
    expect(state.memorials).toHaveLength(1);

    room.removeClient(guest.socket);
    room.removeClient(host.socket);
    await room.checkpoint();

    const reopened = new RoomSession("graves", () => {}, directory);
    const returning = new Client(reopened, "Ada", "a");
    returning.send({ type: "start_game" });
    vi.advanceTimersByTime(200);
    expect(returning.state!.memorials).toEqual(stones);
    beside(returning, x, y);
    returning.act({ type: "REMOVE_MEMORIAL", memorialId: stones[0].id });
    expect(returning.state!.memorials).toEqual([]);
    reopened.removeClient(returning.socket);
    await reopened.checkpoint();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
