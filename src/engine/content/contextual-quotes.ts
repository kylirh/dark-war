/**
 * Authored optional speech lines and a pure selector. Callers supply facts and
 * the listener's last-shown ticks; scheduling, conversations and persistence
 * live elsewhere.
 */

export type ContextualQuoteSpeaker = "mechanic" | "farmer" | "scout";

export type ContextualQuoteCondition =
  | "firstApproach"
  | "recentRepair"
  | "harvest";

export interface ContextualQuoteFacts {
  firstApproach: boolean;
  recentRepair: boolean;
  harvest: boolean;
}

export interface ContextualQuoteLine {
  id: string;
  speaker: ContextualQuoteSpeaker;
  condition: ContextualQuoteCondition;
  text: string;
  /** Higher wins. */
  priority: number;
  /** Ticks after last shown before the line may repeat; Infinity = once. */
  cooldownTicks: number;
}

export interface ContextualQuoteRequest {
  speaker: ContextualQuoteSpeaker;
  facts: Readonly<ContextualQuoteFacts>;
  /** Last tick each line ID was shown to this listener. */
  lastShownTicks: Readonly<Record<string, number>>;
  nowTick: number;
}

const REPAIR_COOLDOWN_TICKS = 1800;
const HARVEST_COOLDOWN_TICKS = 1200;

export const CONTEXTUAL_QUOTES: readonly ContextualQuoteLine[] = Object.freeze([
  {
    id: "farmer.approach",
    speaker: "farmer",
    condition: "firstApproach",
    text: "Mind the seedlings, friend!",
    priority: 10,
    cooldownTicks: Number.POSITIVE_INFINITY,
  },
  {
    id: "farmer.harvest",
    speaker: "farmer",
    condition: "harvest",
    text: "Now that's a fine crop.",
    priority: 30,
    cooldownTicks: HARVEST_COOLDOWN_TICKS,
  },
  {
    id: "farmer.repair",
    speaker: "farmer",
    condition: "recentRepair",
    text: "Fence looks sturdy again.",
    priority: 20,
    cooldownTicks: REPAIR_COOLDOWN_TICKS,
  },
  {
    id: "mechanic.approach",
    speaker: "mechanic",
    condition: "firstApproach",
    text: "Got a wrench for you.",
    priority: 10,
    cooldownTicks: Number.POSITIVE_INFINITY,
  },
  {
    id: "mechanic.harvest",
    speaker: "mechanic",
    condition: "harvest",
    text: "Fresh greens for the crew!",
    priority: 20,
    cooldownTicks: HARVEST_COOLDOWN_TICKS,
  },
  {
    id: "mechanic.repair",
    speaker: "mechanic",
    condition: "recentRepair",
    text: "Nice weld. Holds like new.",
    priority: 30,
    cooldownTicks: REPAIR_COOLDOWN_TICKS,
  },
  {
    id: "scout.approach",
    speaker: "scout",
    condition: "firstApproach",
    text: "Hey there! Safe roads today.",
    priority: 10,
    cooldownTicks: Number.POSITIVE_INFINITY,
  },
  {
    id: "scout.harvest",
    speaker: "scout",
    condition: "harvest",
    text: "Smells like supper out here.",
    priority: 20,
    cooldownTicks: HARVEST_COOLDOWN_TICKS,
  },
  {
    id: "scout.repair",
    speaker: "scout",
    condition: "recentRepair",
    text: "That wall is looking great.",
    priority: 30,
    cooldownTicks: REPAIR_COOLDOWN_TICKS,
  },
] satisfies ContextualQuoteLine[]);

/**
 * Returns the highest-priority eligible line for the speaker, breaking ties by
 * ascending ID, or undefined when nothing qualifies. Never mutates its input.
 */
export function selectContextualQuote(
  request: ContextualQuoteRequest,
  catalog: readonly ContextualQuoteLine[] = CONTEXTUAL_QUOTES,
): ContextualQuoteLine | undefined {
  let best: ContextualQuoteLine | undefined;
  for (const line of catalog) {
    if (line.speaker !== request.speaker) continue;
    if (!request.facts[line.condition]) continue;
    if (!isOffCooldown(line, request)) continue;
    if (best === undefined || outranks(line, best)) best = line;
  }
  return best;
}

function isOffCooldown(
  line: ContextualQuoteLine,
  request: ContextualQuoteRequest,
): boolean {
  const lastShown = request.lastShownTicks[line.id];
  if (lastShown === undefined) return true;
  return request.nowTick - lastShown >= line.cooldownTicks;
}

function outranks(
  candidate: ContextualQuoteLine,
  current: ContextualQuoteLine,
): boolean {
  if (candidate.priority !== current.priority) {
    return candidate.priority > current.priority;
  }
  return candidate.id < current.id;
}
