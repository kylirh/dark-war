/** Tab-local checkpoints for the Vite browser session. */
import { Game } from "../../engine/core/game";
import { CONVERSATION_PAUSE } from "../../engine/systems/simulation/conversation";
import {
  ConversationSession,
  SerializedState,
  SignView,
} from "../../engine/types";

interface DevelopmentCheckpoint {
  state: SerializedState;
  fov: boolean;
  playerStart: [number, number];
  conversation?: ConversationSession;
  sign?: SignView;
}

function storageKey(): string {
  return `dark-war:dev-checkpoint:v1:${location.pathname}${location.search}`;
}

/** Save the active offline run synchronously before the browser reloads. */
export function writeDevelopmentCheckpoint(game: Game): void {
  const state = game.getState();
  if (state.multiplayer.mode !== "offline" || state.terrainPrototype) return;

  try {
    const sign = game.getSignView();
    const checkpoint: DevelopmentCheckpoint = {
      state: game.serialize(),
      fov: state.options.fov,
      playerStart: state.playerStart,
      conversation: state.conversations.get(state.player.id),
      sign: sign?.activity ? undefined : sign,
    };
    sessionStorage.setItem(storageKey(), JSON.stringify(checkpoint));
  } catch (error) {
    console.warn("Unable to save the development checkpoint.", error);
  }
}

/** Consume a checkpoint once and rebuild the game using its existing loader. */
export function takeDevelopmentCheckpoint(): Game | undefined {
  try {
    const key = storageKey();
    const raw = sessionStorage.getItem(key);
    if (!raw) return undefined;
    sessionStorage.removeItem(key);
    const checkpoint = JSON.parse(raw) as DevelopmentCheckpoint;

    const game = new Game({ worldSeed: checkpoint.state.simulationSeed });
    game.deserialize(checkpoint.state);
    const state = game.getState();
    state.options.fov = checkpoint.fov;
    state.playerStart = checkpoint.playerStart;
    // The restored tab has no held keys or active pointer gesture.
    state.player.velocityX = 0;
    state.player.velocityY = 0;
    game.updateFOV();

    if (checkpoint.conversation) {
      state.conversations.set(state.player.id, checkpoint.conversation);
      if (game.getConversationView()) {
        state.sim.pauseReasons.add(CONVERSATION_PAUSE);
      } else {
        state.conversations.delete(state.player.id);
      }
    }
    if (
      checkpoint.sign &&
      state.signs.some((sign) => sign.id === checkpoint.sign?.id)
    ) {
      state.activeSignViews.set(state.player.id, checkpoint.sign);
    }
    return game;
  } catch (error) {
    console.warn("Unable to restore the development checkpoint.", error);
    return undefined;
  }
}
