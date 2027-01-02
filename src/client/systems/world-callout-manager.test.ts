/** Tests for client-only callout deduplication, queues, and wall-clock timing. */

import { afterEach, describe, expect, it } from "vitest";
import { WorldCallout } from "../../engine/types";
import { WorldCalloutManager } from "./world-callout-manager";

function speech(
  id: string,
  speakerId: string,
  text: string = "Hello",
): WorldCallout {
  return {
    id,
    kind: "speech",
    speakerId,
    text,
    worldX: 10,
    worldY: 20,
    priority: "normal",
  };
}

function thought(
  id: string,
  speakerId: string,
  text: string = "Hmm",
): WorldCallout {
  return {
    id,
    kind: "thought",
    speakerId,
    text,
    worldX: 10,
    worldY: 20,
    priority: "normal",
  };
}

function reaction(id: string, speakerId: string): WorldCallout {
  return {
    id,
    kind: "reaction",
    speakerId,
    reactionId: "gasp",
    worldX: 10,
    worldY: 20,
    priority: "normal",
  };
}

function viewById(
  manager: WorldCalloutManager,
  nowMs: number,
  id: string,
): ReturnType<WorldCalloutManager["getActive"]>[number] {
  const view = manager
    .getActive(nowMs)
    .find((entry) => entry.callout.id === id);
  if (!view) throw new Error(`Missing callout ${id}`);
  return view;
}

function stubMatchMedia(matches: boolean): {
  calls: () => number;
  setMatches: (value: boolean) => void;
  restore: () => void;
} {
  const previous = globalThis.matchMedia;
  let calls = 0;
  globalThis.matchMedia = ((query: string) => {
    calls += 1;
    return {
      get matches() {
        return query === "(prefers-reduced-motion: reduce)" ? matches : false;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof matchMedia;
  return {
    calls: () => calls,
    setMatches: (value: boolean) => {
      matches = value;
    },
    restore: () => {
      globalThis.matchMedia = previous;
    },
  };
}

describe("WorldCalloutManager", () => {
  const restorers: Array<() => void> = [];

  afterEach(() => {
    while (restorers.length > 0) restorers.pop()?.();
  });

  it("deduplicates retransmitted snapshot callouts", () => {
    const manager = new WorldCalloutManager();
    const callout = speech("one", "speaker");

    expect(manager.ingest([callout], 100)).toEqual([callout]);
    expect(manager.ingest([callout], 150)).toEqual([]);
    expect(manager.getActive(200)).toHaveLength(1);
  });

  it("does not stack the same line for one speaker", () => {
    const manager = new WorldCalloutManager();
    const first = speech("one", "speaker", "Same line");
    const repeated = speech("two", "speaker", "Same line");

    expect(manager.ingest([first], 100)).toEqual([first]);
    expect(manager.ingest([repeated], 150)).toEqual([]);
    expect(manager.getActive(200).map((view) => view.callout.id)).toEqual([
      "one",
    ]);
  });

  it("queues lines from the same speaker instead of replacing them", () => {
    const manager = new WorldCalloutManager();
    manager.ingest(
      [speech("one", "speaker", "First"), speech("two", "speaker", "Second")],
      0,
    );

    expect(manager.getActive(100)[0].callout.id).toBe("one");
    expect(manager.getActive(5_100)[0].callout.id).toBe("two");
  });

  it("uses wall-clock durations and clears on world changes", () => {
    const manager = new WorldCalloutManager();
    manager.setWorld("earth", "outside");
    manager.ingest([speech("one", "speaker")], 0);

    expect(manager.getActive(1_000)[0].opacity).toBeGreaterThan(0.9);
    manager.setWorld("megacorp", "floor-1");
    expect(manager.getActive(1_000)).toEqual([]);
  });

  it("starts speech, thought, and reaction entrances at the layout floor", () => {
    const manager = new WorldCalloutManager();
    manager.ingest(
      [
        speech("speech", "a"),
        thought("thought", "b"),
        reaction("reaction", "c"),
      ],
      0,
    );

    expect(viewById(manager, 0, "speech").scale).toBe(0.86);
    expect(viewById(manager, 0, "thought").scale).toBe(0.86);
    expect(viewById(manager, 0, "reaction").scale).toBe(0.86);
    expect(viewById(manager, -40, "speech").ageMs).toBe(0);
    expect(viewById(manager, -40, "speech").scale).toBe(0.86);
  });

  it("uses distinct entrance scales while each kind is still growing", () => {
    const manager = new WorldCalloutManager();
    manager.ingest(
      [
        speech("speech", "a"),
        thought("thought", "b"),
        reaction("reaction", "c"),
      ],
      0,
    );

    const speechScale = viewById(manager, 40, "speech").scale;
    const thoughtScale = viewById(manager, 40, "thought").scale;
    const reactionScale = viewById(manager, 40, "reaction").scale;

    expect(speechScale).toBeGreaterThan(0.86);
    expect(thoughtScale).toBeGreaterThan(0.86);
    expect(reactionScale).toBeGreaterThan(0.86);
    expect(speechScale).toBeLessThan(1);
    expect(thoughtScale).toBeLessThan(1);
    expect(reactionScale).toBeLessThan(1);
    expect(thoughtScale).toBeLessThan(speechScale);
    expect(speechScale).toBeLessThan(reactionScale);
    expect(speechScale).toBeCloseTo(
      0.86 + (1 - Math.pow(1 - 40 / 180, 3)) * 0.14,
    );
  });

  it("settles each kind to scale 1 well before expiry", () => {
    const manager = new WorldCalloutManager();
    manager.ingest(
      [
        speech("speech", "a"),
        thought("thought", "b"),
        reaction("reaction", "c"),
      ],
      0,
    );

    expect(viewById(manager, 180, "speech").scale).toBe(1);
    expect(viewById(manager, 90, "reaction").scale).toBe(1);
    expect(viewById(manager, 340, "thought").scale).toBe(1);
    expect(viewById(manager, 400, "speech").scale).toBe(1);
    expect(viewById(manager, 400, "thought").scale).toBe(1);
    expect(viewById(manager, 400, "reaction").scale).toBe(1);
    expect(viewById(manager, 400, "speech").opacity).toBe(1);
    expect(manager.getActive(400)).toHaveLength(3);
  });

  it("does not restart entrance motion after duplicate ingestion", () => {
    const manager = new WorldCalloutManager();
    const callout = speech("one", "speaker");
    manager.ingest([callout], 0);

    const during = viewById(manager, 90, "one");
    expect(during.scale).toBeGreaterThan(0.86);
    expect(during.scale).toBeLessThan(1);
    expect(manager.ingest([callout], 90)).toEqual([]);

    const again = viewById(manager, 90, "one");
    expect(again.ageMs).toBe(90);
    expect(again.scale).toBe(during.scale);
    expect(viewById(manager, 180, "one").scale).toBe(1);
  });

  it("starts entrance motion when a queued callout becomes active", () => {
    const manager = new WorldCalloutManager();
    manager.ingest(
      [speech("one", "speaker", "First"), speech("two", "speaker", "Second")],
      0,
    );

    expect(viewById(manager, 180, "one").scale).toBe(1);
    const promoted = manager.getActive(2_000);
    expect(promoted).toHaveLength(1);
    expect(promoted[0].callout.id).toBe("two");
    expect(promoted[0].ageMs).toBe(0);
    expect(promoted[0].scale).toBe(0.86);
    expect(viewById(manager, 2_090, "two").scale).toBeGreaterThan(0.86);
    expect(viewById(manager, 2_090, "two").scale).toBeLessThan(1);
    expect(viewById(manager, 2_180, "two").scale).toBe(1);
  });

  it("restarts entrance motion after a plane reset", () => {
    const manager = new WorldCalloutManager();
    manager.setWorld("earth", "outside");
    manager.ingest([speech("one", "speaker")], 0);
    expect(viewById(manager, 90, "one").scale).toBeGreaterThan(0.86);

    manager.setWorld("megacorp", "floor-1");
    expect(manager.getActive(90)).toEqual([]);

    manager.ingest([speech("two", "speaker")], 90);
    expect(viewById(manager, 90, "two").ageMs).toBe(0);
    expect(viewById(manager, 90, "two").scale).toBe(0.86);
    expect(viewById(manager, 180, "two").scale).toBeGreaterThan(0.86);
    expect(viewById(manager, 270, "two").scale).toBe(1);
  });

  it("keeps fade and expiry timing unchanged", () => {
    const manager = new WorldCalloutManager();
    manager.ingest([speech("speech", "a"), reaction("reaction", "b")], 0);

    expect(viewById(manager, 0, "speech").opacity).toBe(0);
    expect(viewById(manager, 60, "speech").opacity).toBe(0.5);
    expect(viewById(manager, 120, "speech").opacity).toBe(1);
    expect(viewById(manager, 1_140, "reaction").opacity).toBe(0.5);
    expect(manager.getActive(1_250).map((view) => view.callout.id)).toEqual([
      "speech",
    ]);
    expect(viewById(manager, 1_890, "speech").opacity).toBe(0.5);
    expect(manager.getActive(2_000)).toEqual([]);
  });

  it("holds scale at 1 when reduced motion is preferred", () => {
    const media = stubMatchMedia(true);
    restorers.push(media.restore);
    const manager = new WorldCalloutManager();
    manager.ingest(
      [
        speech("speech", "a"),
        thought("thought", "b"),
        reaction("reaction", "c"),
      ],
      0,
    );

    expect(viewById(manager, 0, "speech").scale).toBe(1);
    expect(viewById(manager, 40, "thought").scale).toBe(1);
    expect(viewById(manager, 40, "reaction").scale).toBe(1);
    expect(viewById(manager, 400, "speech").scale).toBe(1);
    expect(viewById(manager, 60, "speech").opacity).toBe(0.5);
    expect(viewById(manager, 1_890, "speech").opacity).toBe(0.5);
    expect(manager.getActive(1_250).map((view) => view.callout.id)).toEqual([
      "speech",
      "thought",
    ]);
    expect(manager.getActive(2_000).map((view) => view.callout.id)).toEqual([
      "thought",
    ]);
    expect(media.calls()).toBe(1);
    manager.getActive(80);
    manager.getActive(160);
    expect(media.calls()).toBe(1);
  });

  it("respects preference changes during active and queued entrances", () => {
    const media = stubMatchMedia(false);
    restorers.push(media.restore);
    const manager = new WorldCalloutManager();
    manager.ingest(
      [
        speech("one", "speaker", "First"),
        speech("two", "speaker", "Second"),
        speech("three", "speaker", "Third"),
      ],
      0,
    );

    const active = viewById(manager, 40, "one");
    expect(active.scale).toBeLessThan(1);
    media.setMatches(true);
    expect(viewById(manager, 40, "one")).toEqual({ ...active, scale: 1 });
    media.setMatches(false);
    expect(viewById(manager, 40, "one")).toEqual(active);
    expect(viewById(manager, 1_890, "one").opacity).toBe(0.5);

    media.setMatches(true);
    const queued = viewById(manager, 2_000, "two");
    expect(queued.ageMs).toBe(0);
    expect(queued.scale).toBe(1);
    media.setMatches(false);
    const animated = viewById(manager, 2_040, "two");
    expect(animated.scale).toBeCloseTo(active.scale);
    expect(animated.opacity).toBe(active.opacity);
    media.setMatches(true);
    expect(viewById(manager, 2_040, "two")).toEqual({
      ...animated,
      scale: 1,
    });
    expect(viewById(manager, 4_000, "three").ageMs).toBe(0);
    expect(media.calls()).toBe(1);
  });

  it("animates scale when matchMedia is unavailable", () => {
    const previous = globalThis.matchMedia;
    restorers.push(() => {
      globalThis.matchMedia = previous;
    });
    // Headless and Node test hosts may omit matchMedia entirely.
    // @ts-expect-error -- intentional missing-API fallback
    delete globalThis.matchMedia;

    const manager = new WorldCalloutManager();
    manager.ingest([speech("one", "speaker")], 0);
    expect(viewById(manager, 0, "one").scale).toBe(0.86);
    expect(viewById(manager, 90, "one").scale).toBeGreaterThan(0.86);
    expect(viewById(manager, 180, "one").scale).toBe(1);
  });
});
