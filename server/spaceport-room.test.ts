/** Durable resume identity preserves pilot purchases and ground location. */
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { WebSocket } from "ws";
import { Game } from "../src/engine/core/game";
import {
  BADDLAR_TERMINAL,
  SHIPYARD_POSITION,
} from "../src/engine/core/spaceport-world";
import { buyHull, startPilot } from "../src/engine/flight/pilot-progress";
import { ItemType, SerializedState } from "../src/engine/types";
import { setPositionFromGrid } from "../src/engine/utils/helpers";
import { RoomSession } from "./multiplayer-server";
import { saveRoomCheckpoint } from "./room-checkpoint";

it("resumes the same paid hull after closing and reopening a room", async () => {
  const directory = mkdtempSync(join(tmpdir(), "dark-war-pilot-"));
  const credential = "a".repeat(64);
  const game = new Game({ mode: "online", worldSeed: 122 });
  game.resetToWorld(BADDLAR_TERMINAL);
  const state = game.getState();
  startPilot(state.player);
  setPositionFromGrid(
    state.player,
    SHIPYARD_POSITION[0],
    SHIPYARD_POSITION[1] + 1,
  );
  expect(buyHull(state, state.player, "retrowflex")).toContain("ready");
  saveRoomCheckpoint(directory, "port", {
    seed: 122,
    worlds: [game.serialize()],
    pilots: [
      {
        verifier: createHash("sha256").update(credential).digest("hex"),
        address: BADDLAR_TERMINAL,
        player: game.serializePilot(state.player),
      },
    ],
  });
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const room = new RoomSession("port", () => {}, directory);
      let received: SerializedState | undefined;
      const socket = {
        readyState: WebSocket.OPEN,
        send: (raw: string): void => {
          const packet = JSON.parse(raw) as {
            type: string;
            state?: SerializedState;
          };
          if (packet.type === "state_full") received = packet.state;
        },
      } as WebSocket;
      room.addClient(socket, "Pilot", credential);
      room.handleMessage(socket, Buffer.from('{"type":"start_game"}'));
      try {
        expect(received?.player.id).toBe(state.player.id);
        expect(received?.player.pilot?.hulls).toEqual(["retrowflex"]);
        expect(received?.player.itemCounts[ItemType.COIN]).toBeUndefined();
        expect(received?.worldSpaceId).toBe(BADDLAR_TERMINAL.spaceId);
      } finally {
        room.removeClient(socket);
        await room.checkpoint();
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
