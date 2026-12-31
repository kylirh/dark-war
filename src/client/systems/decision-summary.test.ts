import { describe, expect, it } from "vitest";
import type { AgentComponent } from "../../engine/types";
import { formatDecisionSummary } from "./decision-summary";

/** Freeze nested data too, so any write throws in strict mode. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const decided = (): AgentComponent => ({
  decisionEpoch: 7,
  nextDecisionTick: 140,
  currentGoal: "work",
  activity: { kind: "repair", targetX: 12, targetY: 8, underway: true },
  lastDecision: {
    tick: 120,
    selected: "work",
    candidates: [
      { goal: "work", score: 0.756, reason: "damaged wall nearby" },
      { goal: "eat", score: 0.5, reason: "a little hungry" },
      { goal: "idle", score: 0, reason: "" },
      { goal: "sleep", score: -1, reason: "   " },
    ],
  },
});

describe("formatDecisionSummary", () => {
  it("lists the goal, activity, epoch, tick and scores in recorded order", () => {
    expect(formatDecisionSummary(decided())).toEqual([
      "Goal: work",
      "Activity: repair at 12, 8 (underway)",
      "Decision epoch: 7",
      "Next decision: eligible at tick 140",
      "Suspended goal: none",
      "Suspended activity: none",
      "Blocked destinations: none recorded",
      "Last decision: tick 120",
      "Selected goal: work",
      "Candidates:",
      "- work: 0.76 (damaged wall nearby)",
      "- eat: 0.5 (a little hungry)",
      "- idle: 0 (no reason given)",
      "- sleep: -1 (no reason given)",
    ]);
  });

  it("shows a suspended errand and blocked destinations in recorded order", () => {
    const agent = decided();
    agent.suspended = {
      goal: "eat",
      activity: { kind: "eat", targetX: 1, targetY: 5 },
    };
    agent.blocked = [
      { key: "z", attempts: 3, retryTick: 190 },
      { key: "a", attempts: 1, retryTick: 160 },
    ];
    expect(formatDecisionSummary(deepFreeze(agent)).slice(4, 9)).toEqual([
      "Suspended goal: eat",
      "Suspended activity: eat at 1, 5 (on the way)",
      "Blocked destinations:",
      "- z: attempts 3, retry at tick 190",
      "- a: attempts 1, retry at tick 160",
    ]);
  });

  it("explains an actor with no agent", () => {
    expect(formatDecisionSummary(undefined)).toEqual([
      "No agent: this actor does not choose goals.",
    ]);
  });

  it("explains an agent that has not decided anything yet", () => {
    expect(
      formatDecisionSummary({
        decisionEpoch: 0,
        nextDecisionTick: 0,
        currentGoal: "idle",
      }),
    ).toEqual([
      "Goal: idle",
      "Activity: none",
      "Decision epoch: 0",
      "Next decision: eligible at tick 0",
      "Suspended goal: none",
      "Suspended activity: none",
      "Blocked destinations: none recorded",
      "Last decision: none recorded yet",
    ]);
  });

  it("explains a decision with no candidates", () => {
    const agent = decided();
    agent.lastDecision!.candidates = [];
    expect(formatDecisionSummary(agent).at(-1)).toBe(
      "Candidates: none recorded",
    );
  });

  it("shows the selected goal apart from a goal that changed since", () => {
    const agent = decided();
    agent.currentGoal = "flee";
    const lines = formatDecisionSummary(agent);
    expect(lines).toContain("Goal: flee");
    expect(lines).toContain("Selected goal: work");
  });

  it("says when an activity is still on the way", () => {
    const agent = decided();
    delete agent.activity!.underway;
    expect(formatDecisionSummary(agent)[1]).toBe(
      "Activity: repair at 12, 8 (on the way)",
    );
  });

  it("names the actor being helped", () => {
    const agent = decided();
    agent.activity = {
      kind: "help",
      targetX: 3,
      targetY: 4,
      targetId: "marda",
    };
    expect(formatDecisionSummary(agent)[1]).toBe(
      "Activity: help marda at 3, 4 (on the way)",
    );
  });

  it("reads frozen input and gives the same answer every time", () => {
    const agent = deepFreeze(decided());
    expect(formatDecisionSummary(agent)).toEqual(formatDecisionSummary(agent));
    expect(agent).toEqual(decided());
  });
});
