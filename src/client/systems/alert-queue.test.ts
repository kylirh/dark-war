/** Tests for alert duration, ordering, and maximum-count behavior. */

import { describe, expect, it } from "vitest";
import {
  AlertQueue,
  DEFAULT_ALERT_DURATION_MS,
  MAX_ALERT_MESSAGES,
} from "./alert-queue";

describe("AlertQueue", () => {
  it("uses a five-second default and preserves custom durations", () => {
    const queue = new AlertQueue();

    const defaultAlert = queue.enqueue("default", 100);
    const customAlert = queue.enqueue("custom", 200, 1_250);

    expect(defaultAlert?.added.durationMs).toBe(DEFAULT_ALERT_DURATION_MS);
    expect(customAlert?.added.durationMs).toBe(1_250);
  });

  it("keeps oldest-to-newest order and evicts the oldest at six messages", () => {
    const queue = new AlertQueue();
    for (let i = 0; i < MAX_ALERT_MESSAGES; i++) {
      queue.enqueue(`message ${i}`, i);
    }

    const result = queue.enqueue("newest", 100);

    expect(result?.evicted?.text).toBe("message 0");
    expect(queue.getMessages().map((message) => message.text)).toEqual([
      "message 1",
      "message 2",
      "message 3",
      "message 4",
      "message 5",
      "newest",
    ]);
  });

  it("refreshes the newest alert instead of adding a duplicate", () => {
    const queue = new AlertQueue();

    const first = queue.enqueue("same message", 100, 500);
    const repeated = queue.enqueue("same message", 200, 1_000);

    expect(repeated?.repeated).toBe(true);
    expect(repeated?.added.id).toBe(first?.added.id);
    expect(repeated?.added.startedAtMs).toBe(200);
    expect(repeated?.added.durationMs).toBe(1_000);
    expect(queue.getMessages()).toHaveLength(1);
  });

  it("keeps an earlier snapshot's timestamps when an identical alert refreshes", () => {
    const queue = new AlertQueue();
    queue.enqueue("same message", 100, 500);
    const snapshot = queue.getMessages();

    queue.enqueue("same message", 200, 1_000);

    expect(snapshot[0]?.startedAtMs).toBe(100);
    expect(snapshot[0]?.durationMs).toBe(500);
    expect(queue.getMessages()[0]?.startedAtMs).toBe(200);
    expect(queue.getMessages()[0]?.durationMs).toBe(1_000);
  });

  it("does not let callers mutate the queue through a returned record", () => {
    const queue = new AlertQueue();
    queue.enqueue("alert", 100, 500);

    const snapshot = queue.getMessages();
    snapshot[0]!.text = "mutated";
    snapshot[0]!.startedAtMs = 999;
    snapshot[0]!.durationMs = 1;

    const current = queue.getMessages();
    expect(current[0]?.text).toBe("alert");
    expect(current[0]?.startedAtMs).toBe(100);
    expect(current[0]?.durationMs).toBe(500);
  });
});
