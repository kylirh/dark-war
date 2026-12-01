/** Records narrative messages and routes new ones to the transient alert HUD. */
import { GameState } from "../types";
import { emitPlayerAlert } from "./player-alerts";

export const MAX_STORY_MESSAGES = 200;

/** Insert a story message unless it is already the newest log entry. */
export function addStoryMessage(story: string[], message: string): boolean {
  if (story[0] === message) return false;

  story.unshift(message);
  if (story.length > MAX_STORY_MESSAGES) story.pop();
  return true;
}

/** Announce a new story message while retaining its narrative history for saves. */
export function publishStoryMessage(state: GameState, message: string): void {
  if (addStoryMessage(state.story, message)) emitPlayerAlert(state, message);
}
