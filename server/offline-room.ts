/** Promote a trusted desktop save into independently simulated LAN planes. */
import { createHash } from "node:crypto";
import { worldAddressKey } from "../src/engine/core/world-space";
import { SerializedState } from "../src/engine/types";
import { RoomCheckpoint } from "./room-checkpoint";

export interface OfflineRoom {
  state: SerializedState;
  credential: string;
}

/** Convert only on the private parent channel. Never accept a save over the network. */
export function importOfflineRoom({
  state,
  credential,
}: OfflineRoom): RoomCheckpoint {
  if (
    !/^[a-f0-9]{64}$/.test(credential) ||
    state.multiplayer.mode !== "offline" ||
    state.players.length !== 1 ||
    state.players[0].id !== state.player.id ||
    state.multiplayer.localPlayerId !== state.player.id ||
    state.player.hp <= 0 ||
    state.offlineFlight?.actorId
  )
    throw new Error("Cannot host this single-player session");
  const address = { spaceId: state.worldSpaceId, planeId: state.worldPlaneId };
  const { offlineFlight, levels, ...rest } = state;
  const active: SerializedState = {
    ...rest,
    levels: [],
    sounds: [],
    alerts: [],
    callouts: [],
    effects: [],
    multiplayer: { mode: "online", localPlayerId: state.player.id },
    sim: {
      nowTick: state.sim.nowTick,
      mode: "REALTIME",
      timeScale: 1,
      targetTimeScale: 1,
    },
  };
  // A revisited plane can also have a stale cached snapshot. Live edits win.
  const worlds = [active];
  for (const level of levels) {
    if (
      worldAddressKey({
        spaceId: level.worldSpaceId,
        planeId: level.worldPlaneId,
      }) === worldAddressKey(address)
    )
      continue;
    worlds.push({ ...active, ...level });
  }
  return {
    seed: state.simulationSeed,
    flight: offlineFlight?.world,
    worlds,
    pilots: [
      {
        verifier: createHash("sha256").update(credential).digest("hex"),
        player: state.player,
        address,
      },
    ],
  };
}
