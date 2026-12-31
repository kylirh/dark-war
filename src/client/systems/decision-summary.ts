/**
 * Plain-text summary of an actor's retained goal decision.
 *
 * Read-only groundwork for the development inspector: it formats what
 * `agent-decisions.ts` already recorded and never touches the simulation.
 */

import type {
  AgentActivity,
  AgentComponent,
  AgentDecisionScore,
} from "../../engine/types";

/** Describe an agent's current goal and last scored decision, one fact a line. */
export function formatDecisionSummary(
  agent: Readonly<AgentComponent> | undefined,
): string[] {
  if (!agent) return ["No agent: this actor does not choose goals."];

  const lines = [
    `Goal: ${agent.currentGoal}`,
    `Activity: ${formatActivity(agent.activity)}`,
    `Decision epoch: ${agent.decisionEpoch}`,
    `Next decision: eligible at tick ${agent.nextDecisionTick}`,
    `Suspended goal: ${agent.suspended?.goal ?? "none"}`,
    `Suspended activity: ${formatActivity(agent.suspended?.activity)}`,
  ];
  if (agent.blocked?.length) {
    lines.push("Blocked destinations:");
    for (const { key, attempts, retryTick } of agent.blocked) {
      lines.push(`- ${key}: attempts ${attempts}, retry at tick ${retryTick}`);
    }
  } else {
    lines.push("Blocked destinations: none recorded");
  }

  const decision = agent.lastDecision;
  if (!decision) {
    lines.push("Last decision: none recorded yet");
    return lines;
  }

  lines.push(
    `Last decision: tick ${decision.tick}`,
    `Selected goal: ${decision.selected}`,
  );
  if (decision.candidates.length === 0) {
    lines.push("Candidates: none recorded");
    return lines;
  }
  lines.push("Candidates:", ...decision.candidates.map(formatCandidate));
  return lines;
}

function formatActivity(activity: Readonly<AgentActivity> | undefined): string {
  if (!activity) return "none";
  const stage = activity.underway ? "underway" : "on the way";
  const helped = activity.targetId ? ` ${activity.targetId}` : "";
  return `${activity.kind}${helped} at ${activity.targetX}, ${activity.targetY} (${stage})`;
}

function formatCandidate(candidate: Readonly<AgentDecisionScore>): string {
  const reason = candidate.reason.trim() || "no reason given";
  return `- ${candidate.goal}: ${formatScore(candidate.score)} (${reason})`;
}

/** At most two decimals, without trailing zeros. */
function formatScore(score: number): string {
  return String(Number(score.toFixed(2)));
}
