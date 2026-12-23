/**
 * Authored daily routines, keyed by `RoutineComponent.defId`.
 *
 * Data only. A routine divides the day into blocks and names the places an
 * actor likes to be. Needs decide when a block's meal or bedtime actually
 * matters, so a routine is a habit rather than a script.
 */

/** What a stretch of the day is meant for. */
export type RoutineBlockKind = "work" | "meal" | "gather" | "leisure" | "sleep";

export interface RoutineBlock {
  /** World-clock hours. A block may cross midnight. */
  start: number;
  end: number;
  kind: RoutineBlockKind;
}

/** Grid cells in order of preference. Later cells are used when earlier ones fail. */
export type RoutineStops = readonly (readonly [number, number])[];

export interface RoutineDef {
  blocks: readonly RoutineBlock[];
  stops: {
    bed: RoutineStops;
    table: RoutineStops;
    /** Shared evening spot, close enough to others for conversation. */
    supper: RoutineStops;
    /** Work rounds. The actor moves to the next one every hour. */
    rounds: RoutineStops;
  };
  /** Short thoughts and remarks, one chosen when the activity begins. */
  lines: {
    eat: readonly string[];
    sleep: readonly string[];
    tend: readonly string[];
    flee: readonly string[];
    help: readonly string[];
    resume: readonly string[];
    /** Muttered when somebody talks to them in bed. */
    groggy: readonly string[];
  };
}

export const ROUTINE_DEFS: Record<string, RoutineDef> = {
  "settler.workshop-builder": {
    blocks: [
      { start: 6.5, end: 7.5, kind: "meal" },
      { start: 7.5, end: 12.5, kind: "work" },
      { start: 12.5, end: 13.5, kind: "meal" },
      { start: 13.5, end: 17.5, kind: "work" },
      { start: 17.5, end: 20, kind: "gather" },
      { start: 20, end: 22, kind: "leisure" },
      { start: 22, end: 6.5, kind: "sleep" },
    ],
    stops: {
      bed: [
        [13, 56],
        [15, 56],
      ],
      table: [
        [16, 56],
        [15, 56],
      ],
      supper: [
        [17, 56],
        [16, 57],
      ],
      // Marda stays near the doors, where new arrivals expect to find her.
      rounds: [
        [15, 56],
        [17, 57],
      ],
    },
    lines: {
      eat: ["Bean stew. Again. Still good.", "Sit. Eat. Then fix things."],
      sleep: ["Just resting my eyes.", "Tomorrow, the gutters."],
      tend: [
        "Where did I leave that wrench?",
        "This hinge has opinions.",
        "Oil, then hope.",
      ],
      flee: ["Not today!", "Tools down! Run!"],
      help: ["Hold still. I've patched worse.", "Let me see that."],
      resume: ["Right. Where was I?", "Now, back to it."],
      groggy: [
        "Marda, half asleep: “Mmf. Is something on fire? No? Then hush.”",
      ],
    },
  },
  "settler.park-builder": {
    blocks: [
      { start: 6, end: 7, kind: "meal" },
      { start: 7, end: 12, kind: "work" },
      { start: 12, end: 13, kind: "meal" },
      { start: 13, end: 17.5, kind: "work" },
      { start: 17.5, end: 20, kind: "gather" },
      { start: 20, end: 21.5, kind: "leisure" },
      { start: 21.5, end: 6, kind: "sleep" },
    ],
    stops: {
      bed: [
        [62, 60],
        [63, 62],
      ],
      table: [
        [64, 61],
        [62, 62],
      ],
      // Bram walks across the park to share supper with Marda.
      supper: [
        [19, 56],
        [18, 57],
      ],
      rounds: [
        [60, 62],
        [62, 59],
        [58, 63],
      ],
    },
    lines: {
      eat: [
        "Tomatoes from the garden. Look at that.",
        "Never skip a meal. Rule one.",
      ],
      sleep: ["The frogs are loud tonight. Good.", "Early start tomorrow."],
      tend: [
        "Come on, little sprout.",
        "Two more rows and I'll sweep up.",
        "Who's been nibbling these?",
      ],
      flee: ["Whoa, whoa, whoa!", "The garden can wait!"],
      help: ["Easy. I've got you.", "Lean on me a minute."],
      resume: ["Now, where was I?", "Okay. Picking up where I left off."],
      groggy: [
        "Bram, half asleep: “Mmh? Pond's fine. Garden's fine. Go to bed.”",
      ],
    },
  },
};

/** One line of small talk, spoken by the actor with this social identity. */
export interface ChatLine {
  who: string;
  text: string;
}

/** Evening exchanges. One is used only when both speakers are present. */
export const SETTLER_CHATS: readonly (readonly [ChatLine, ChatLine])[] = [
  [
    { who: "settler.park-builder", text: "The pond had ducks today. Two!" },
    { who: "settler.workshop-builder", text: "Two! That's nearly a flock." },
  ],
  [
    { who: "settler.workshop-builder", text: "You walked all that way?" },
    { who: "settler.park-builder", text: "For your stew? Every time." },
  ],
  [
    { who: "settler.park-builder", text: "I fixed the fence. Mostly." },
    { who: "settler.workshop-builder", text: "Mostly is how it starts." },
  ],
  [
    { who: "settler.workshop-builder", text: "Heard anyone else out there?" },
    { who: "settler.park-builder", text: "Not yet. I left a light on." },
  ],
  [
    { who: "settler.park-builder", text: "What was this street like, before?" },
    { who: "settler.workshop-builder", text: "Louder. Worse soup." },
  ],
];
