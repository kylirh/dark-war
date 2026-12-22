import { describe, expect, it } from "vitest";
import { Game } from "./game";
import {
  advanceWorldClock,
  createWorldClock,
  getWorldTime,
  isHourWithin,
  phaseAt,
  setWorldTime,
  WORLD_CALENDAR,
} from "./world-clock";

const DAY = WORLD_CALENDAR.ticksPerDay;

describe("world clock", () => {
  it("starts on the first spring morning", () => {
    expect(getWorldTime({ clock: createWorldClock() })).toEqual({
      day: 0,
      hour: 8,
      phase: "day",
      season: "spring",
      dayOfSeason: 1,
      year: 1,
    });
  });

  it("rolls over midnight, seasons and years on the exact tick", () => {
    const at = (ticks: number) => getWorldTime({ clock: { ticks } });
    expect(at(DAY - 1)).toMatchObject({ day: 0, phase: "night" });
    expect(at(DAY - 1).hour).toBeLessThan(24);
    expect(at(DAY)).toMatchObject({ day: 1, hour: 0, dayOfSeason: 2 });
    expect(at(28 * DAY - 1)).toMatchObject({
      season: "spring",
      dayOfSeason: 28,
    });
    expect(at(28 * DAY)).toMatchObject({ season: "summer", dayOfSeason: 1 });
    expect(at(112 * DAY - 1)).toMatchObject({ season: "winter", year: 1 });
    expect(at(112 * DAY)).toMatchObject({ season: "spring", year: 2 });
  });

  it("reads a configured calendar", () => {
    const calendar = { ticksPerDay: 240, daysPerSeason: 2 };
    const clock = createWorldClock(0);
    setWorldTime(clock, 9, 12, calendar);
    expect(getWorldTime({ clock }, calendar)).toMatchObject({
      day: 9,
      hour: 12,
      season: "spring",
      dayOfSeason: 2,
      year: 2,
    });
  });

  it.each([
    [4.99, "night"],
    [5, "dawn"],
    [7, "day"],
    [18, "dusk"],
    [20.5, "night"],
    [0, "night"],
  ])("puts hour %s in %s", (hour, phase) => {
    expect(phaseAt(hour)).toBe(phase);
  });

  it("keeps partial ticks whatever the frame size or time scale", () => {
    const frames = createWorldClock(0);
    const whole = createWorldClock(0);
    for (let i = 0; i < 6000; i++) advanceWorldClock(frames, 12.5);
    advanceWorldClock(whole, 6000 * 12.5);
    expect(frames).toEqual(whole);
    advanceWorldClock(frames, 0);
    expect(frames).toEqual(whole);
  });

  it("matches windows that cross midnight", () => {
    expect(isHourWithin(23, 22, 6)).toBe(true);
    expect(isHourWithin(5.9, 22, 6)).toBe(true);
    expect(isHourWithin(6, 22, 6)).toBe(false);
    expect(isHourWithin(12, 9, 17)).toBe(true);
    expect(isHourWithin(17, 9, 17)).toBe(false);
  });
});

describe("world clock in a game", () => {
  it("survives a save, a level change and resets with a new game", () => {
    const game = new Game();
    game.reset(0);
    setWorldTime(game.getState().clock, 40, 21);
    game.descend();
    expect(getWorldTime(game.getState())).toMatchObject({ day: 40, hour: 21 });

    const loaded = new Game();
    loaded.deserialize(JSON.parse(JSON.stringify(game.serialize())));
    expect(getWorldTime(loaded.getState())).toMatchObject({
      day: 40,
      hour: 21,
      season: "summer",
    });

    loaded.reset(0);
    expect(getWorldTime(loaded.getState())).toMatchObject({ day: 0, hour: 8 });
  });

  it("shares a supplied clock and never resets it", () => {
    const clock = createWorldClock(0);
    setWorldTime(clock, 3, 19);
    const surface = new Game({ mode: "online", clock });
    const floor = new Game({ mode: "online", clock });
    surface.reset(0);
    floor.reset(1);
    advanceWorldClock(clock, 60_000);
    expect(getWorldTime(surface.getState())).toEqual(
      getWorldTime(floor.getState()),
    );
    expect(getWorldTime(floor.getState())).toMatchObject({ day: 3 });
  });
});
