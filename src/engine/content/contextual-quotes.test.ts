import { describe, expect, it } from "vitest";
import {
  CONTEXTUAL_QUOTES,
  selectContextualQuote,
  type ContextualQuoteFacts,
  type ContextualQuoteLine,
  type ContextualQuoteSpeaker,
} from "./contextual-quotes";

const NONE: ContextualQuoteFacts = {
  firstApproach: false,
  recentRepair: false,
  harvest: false,
};

function ask(
  speaker: ContextualQuoteSpeaker,
  facts: Partial<ContextualQuoteFacts>,
  lastShownTicks: Record<string, number> = {},
  nowTick = 5000,
): string | undefined {
  return selectContextualQuote({
    speaker,
    facts: { ...NONE, ...facts },
    lastShownTicks,
    nowTick,
  })?.id;
}

describe("contextual quotes catalog", () => {
  it("has a distinct line per speaker for each condition", () => {
    const speakers = new Set(CONTEXTUAL_QUOTES.map((l) => l.speaker));
    expect(speakers.size).toBeGreaterThanOrEqual(3);
    for (const speaker of speakers) {
      const lines = CONTEXTUAL_QUOTES.filter((l) => l.speaker === speaker);
      expect(lines.map((l) => l.condition).sort()).toEqual([
        "firstApproach",
        "harvest",
        "recentRepair",
      ]);
    }
    const ids = CONTEXTUAL_QUOTES.map((l) => l.id);
    const texts = CONTEXTUAL_QUOTES.map((l) => l.text);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe("selectContextualQuote", () => {
  it("returns nothing when no fact holds", () => {
    expect(ask("mechanic", {})).toBeUndefined();
  });

  it("only returns lines for the requested speaker", () => {
    expect(ask("farmer", { harvest: true })).toBe("farmer.harvest");
    expect(ask("scout", { harvest: true })).toBe("scout.harvest");
  });

  it("prefers the highest priority among competing conditions", () => {
    const all = { firstApproach: true, recentRepair: true, harvest: true };
    expect(ask("mechanic", all)).toBe("mechanic.repair");
    expect(ask("farmer", all)).toBe("farmer.harvest");
  });

  it("falls back to a lower priority line when the best is cooling down", () => {
    const all = { firstApproach: true, recentRepair: true, harvest: true };
    expect(ask("mechanic", all, { "mechanic.repair": 4900 })).toBe(
      "mechanic.harvest",
    );
  });

  it("shows the approach line only once per listener", () => {
    const facts = { firstApproach: true };
    expect(ask("scout", facts)).toBe("scout.approach");
    expect(ask("scout", facts, { "scout.approach": 0 }, 1_000_000)).toBe(
      undefined,
    );
  });

  it("breaks priority ties by ID regardless of catalog order", () => {
    const base = { speaker: "scout", priority: 5, cooldownTicks: 10 } as const;
    const b: ContextualQuoteLine = {
      ...base,
      id: "b",
      condition: "harvest",
      text: "b",
    };
    const a: ContextualQuoteLine = {
      ...base,
      id: "a",
      condition: "recentRepair",
      text: "a",
    };
    const request = {
      speaker: "scout",
      facts: { ...NONE, harvest: true, recentRepair: true },
      lastShownTicks: {},
      nowTick: 0,
    } as const;
    expect(selectContextualQuote(request, [b, a])?.id).toBe("a");
    expect(selectContextualQuote(request, [a, b])?.id).toBe("a");
  });

  it("blocks just before cooldown expiry and allows exactly at it", () => {
    const facts = { recentRepair: true };
    const shown = { "farmer.repair": 1000 };
    expect(ask("farmer", facts, shown, 2799)).toBeUndefined();
    expect(ask("farmer", facts, shown, 2800)).toBe("farmer.repair");
  });

  it("does not mutate frozen input", () => {
    const facts = Object.freeze({ ...NONE, harvest: true });
    const lastShownTicks = Object.freeze({ "scout.harvest": 0 });
    const request = Object.freeze({
      speaker: "scout",
      facts,
      lastShownTicks,
      nowTick: 5000,
    } as const);
    expect(selectContextualQuote(request)?.id).toBe("scout.harvest");
    expect(lastShownTicks).toEqual({ "scout.harvest": 0 });
    expect(facts).toEqual({ ...NONE, harvest: true });
  });

  it("keeps listeners independent", () => {
    const facts = { harvest: true };
    const heardRecently = { "scout.harvest": 4990 };
    expect(ask("scout", facts, heardRecently)).toBeUndefined();
    expect(ask("scout", facts, {})).toBe("scout.harvest");
    expect(ask("scout", facts, heardRecently)).toBeUndefined();
  });
});
