/** Verifies when the music changes, resumes, rests and repeats. */

import { describe, expect, it } from "vitest";
import { MusicAction, MusicDirector, MusicFacts } from "./music-director";
import { SCENE_TRACKS } from "./score";

const CALM: MusicFacts = {
  place: "surface",
  phase: "day",
  driving: false,
  dead: false,
  danger: 0,
  overwhelming: false,
};

/** Feeds facts every 0.2 s, as the music system does. */
class Session {
  public now = 0;

  constructor(public readonly director = new MusicDirector(() => 0.4)) {}

  public run(seconds: number, facts: Partial<MusicFacts> = {}): MusicAction[] {
    const actions: MusicAction[] = [];
    for (const end = this.now + seconds; this.now < end; this.now += 0.2)
      actions.push(...this.director.update(this.now, { ...CALM, ...facts }));
    return actions;
  }

  public end(): void {
    this.director.pieceEnded(this.now);
  }
}

function played(actions: MusicAction[]): string[] {
  return actions.flatMap((action) =>
    action.type !== "play"
      ? []
      : action.piece.kind === "track"
        ? [action.piece.id]
        : [`ensemble:${action.piece.scene}`],
  );
}

describe("MusicDirector", () => {
  it("starts exploration music shortly after arriving", () => {
    const [first, ...rest] = played(new Session().run(5));
    expect(SCENE_TRACKS.day).toContain(first);
    expect(rest).toEqual([]);
  });

  it("rises to combat quickly and lingers before returning", () => {
    const session = new Session();
    const [day] = played(session.run(5));
    const fight = played(session.run(3, { danger: 0.9 }));
    expect(SCENE_TRACKS.combat).toContain(fight.at(-1));
    expect(session.run(5)).toEqual([]);
    const back = session.run(10);
    expect(back).toEqual([
      expect.objectContaining({
        type: "play",
        piece: { kind: "track", id: day },
        resume: true,
      }),
    ]);
  });

  it("ignores a moment of danger", () => {
    const session = new Session();
    session.run(5);
    expect(session.run(0.4, { danger: 0.9 })).toEqual([]);
    expect(session.run(10)).toEqual([]);
  });

  it("does not flicker while danger hovers around the combat threshold", () => {
    const session = new Session();
    session.run(5);
    session.run(2, { danger: 0.6 });
    const actions: MusicAction[] = [];
    for (let i = 0; i < 40; i++)
      actions.push(...session.run(1, { danger: i % 2 ? 0.5 : 0.6 }));
    expect(actions).toEqual([]);
  });

  it("escalates when the player is overwhelmed", () => {
    const session = new Session();
    session.run(5);
    const actions = session.run(4, { danger: 0.9, overwhelming: true });
    expect(played(actions)).toContain("boss-1");
  });

  it("does not count time spent calming down toward a boss", () => {
    const session = new Session();
    session.run(5);
    session.run(3, { danger: 0.9 });
    session.run(8);
    const moment = session.run(0.4, { danger: 0.9, overwhelming: true });
    expect(moment).toEqual([]);
  });

  it("rests between pieces, then lets the ensemble play", () => {
    const session = new Session();
    session.run(5);
    session.end();
    expect(session.run(7)).toEqual([]);
    expect(played(session.run(20))).toEqual(["ensemble:day"]);
  });

  it("can leave the ensemble out", () => {
    const session = new Session(new MusicDirector(() => 0.4, false));
    session.run(5);
    session.end();
    const [next] = played(session.run(30));
    expect(SCENE_TRACKS.day).toContain(next);
  });

  it("plays every track of a scene before repeating any", () => {
    const session = new Session(new MusicDirector(Math.random, false));
    const heard = played(session.run(5));
    while (heard.length < SCENE_TRACKS.day.length) {
      session.end();
      heard.push(...played(session.run(30)));
    }
    expect(new Set(heard).size).toBe(SCENE_TRACKS.day.length);
  });

  it("restarts combat music at once when a track runs out", () => {
    const session = new Session();
    session.run(3, { danger: 0.9 });
    session.end();
    expect(played(session.run(0.4, { danger: 0.9 }))).toHaveLength(1);
  });

  it("lets a piece finish across dusk, and greets night when it is quiet", () => {
    const session = new Session();
    session.run(5);
    expect(session.run(5, { phase: "dusk" })).toEqual([]);
    session.end();
    const night = session.run(1, { phase: "night" });
    expect(night).toEqual([{ type: "sting", id: "sting-nightfall" }]);
  });

  it("changes music when the player changes places", () => {
    const session = new Session();
    session.run(5);
    const actions = session.run(6, { place: "offices" });
    expect(actions[0].type).toBe("stop");
    expect([...SCENE_TRACKS.offices, "ensemble:offices"]).toContain(
      played(actions)[0],
    );
  });

  it("plays driving music only after a real drive begins", () => {
    const session = new Session();
    session.run(5);
    expect(session.run(2, { driving: true })).toEqual([]);
    expect(played(session.run(3, { driving: true }))).toEqual(["driving-1"]);
  });

  it("mourns the player and recovers after respawning", () => {
    const session = new Session();
    session.run(5);
    expect(played(session.run(1, { dead: true }))).toEqual(["fallen"]);
    expect(played(session.run(5))).toHaveLength(1);
  });
});
