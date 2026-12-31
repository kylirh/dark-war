# Future 1992: Dark War Story Guide

This guide establishes the narrative bible for Dark War and reconciles the
game's inherited 1992 _Mission Thunderbolt_ framing with its current cheerful
rebuilding direction (`docs/ART-DIRECTION.md`, `docs/TERRAIN-AND-WORLD.md`) and
spaceflight expansion (`docs/SPACEFLIGHT.md`).

Every section separates **Established** facts (currently in the repo with
verified source paths), **Proposed** additions (authored here for future
implementation; not yet in runtime code), and **Open contradictions** (conflicts
that still require a product decision).

---

## 1. Source Reconciliation

### Established facts (verified in repo)

- **Intro briefing (`src/client/systems/intro-story.ts`):** Frames the game as
  "DoomsDay in the year 2000" on Earth—chemical, biological, and nuclear war
  nurtured by alien invaders from a distant galaxy. You are an Operation
  Thunderbolt operative sent to recover the L.A.M.B. anti-matter bomb from
  MegaCorp International beneath the southern Appalachians (Tennessee/Georgia
  border) and return to Nova Base Alpha, carrying a small black pill and
  encountering the warning "Beware of the Zyths!!!"
- **Playable starting area (`src/engine/core/outside-level.ts`):** Spawns the
  player on `outside/surface` at `(12, 58)` beside a Pickaxe `(14, 58)` and the
  Civic Park sign `(13, 58)`. Marda greets the player at `(15, 56)` beside the
  MegaCorp entrance `(16, 44)`. East lies Civic Park, a terraced hill with a
  cave mouth `(62, 40)` to `caves/park-grotto`, the salvage yard with a broken
  hover-converted 1996 Ford Taurus (`docs/VEHICLES.md`), and the Park Workshop
  at `(57, 56)` tended by Bram (`src/engine/core/actor-factory.ts`). North of
  MegaCorp stands the Baddlar Spaceport entrance at `(11, 29)`
  (`src/engine/core/spaceport-world.ts`).
- **Signs (`src/engine/content/sign-defs.ts`):** Establish a hopeful rebuilding
  tone ("Welcome back, builder... Keep what can be repaired, plant what can
  grow, and leave a light on for the next traveler"), Civic Park, the Park
  Workshop and Crafting Bench, the Baddlar Spaceport and Shipyard, the
  Sidofanikk Exchange and Sidofanikk Greenhouse on Jenivice, the Meltwater
  Crossing, Twilight Solar Relay, Meltwater Weather Beacon, Xennon Airlock
  Exchange, Xennon Mining Tram, Xennon Mine, Xennon Signal Relay, Lantern Relay
  Service Desk, and Switchyard Salvage Exchange.
- **Dialogue (`src/engine/content/social-defs.ts`, `src/engine/content/dialogue-defs.ts`):**
  Marda (`settler.workshop-builder`) hands over the Cognitive Time Dilation
  Module (CTDM), Matter Manipulator, and free Taurus hovercar repair kits, can
  learn the player's name, and can follow or hold the workshop. Bram
  (`settler.park-builder`) tends the Park Workshop and notes the pond is clean
  enough to drink. Snagglepuss (`wildlife.snagglepuss`) bargains stolen items
  for cookies and can be recruited as a companion.
- **Port lore and flight (`docs/SPACEFLIGHT.md`, `src/engine/core/area-regions.ts`, `src/engine/core/world-space-content.ts`):**
  The Baddlar system contains one star, **Baddlar** (teal oceans, green valleys,
  scorched urban belts), **Xennon** (Baddlar's small, metal-rich moon with a
  mining tram, signal relay, and two-level mine at `xennon-mine/upper-gallery`
  and `xennon-mine/lower-gallery`), **Jenivice** (nearly tidally locked: amber
  desert facing the star, lavender ice on the cold side, green jungle twilight
  ring hosting Sidofanikk), **Lantern Relay**, and **Switchyard**. Six 100-coin
  hulls operate from Baddlar Spaceport: Retrowflex, Vezrik, Dromvok, Tarkoz,
  Avarren, and Vyssaro. Beneath Baddlar's park grotto lies `caves/deep-grotto`,
  opening out to `wasteland/red-flats`.
- **Retro-tech and creatures (`src/engine/content/item-defs.ts`, `src/engine/content/monster-defs.ts`, `docs/WORLD-CLOCK.md`):**
  Equipment mixes 1990s/retro-sci-fi staples—Gyrojet weapons, Laser Pistols,
  Vibra Swords, CTDM, Powercells, Keycards, hover-converted 1996 Ford Taurus—
  with gardening tools (Garden Hoe, Watering Can, Corn/Potato seeds). Hostiles
  and wildlife include Mutants, Skulkers, Utility Bots, Wild Dogs, Giant
  Spiders, Icky Lumps, Snagglepusses, and surface Tri-cornes. New worlds start
  on Day 0, Spring 1, Year 1 at 08:00.

### Open contradictions

| Topic                | Current conflict in repo                                                                                                            | Status     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Planet identity      | `intro-story.ts` names Earth (Tennessee/Georgia, Year 2000); `SPACEFLIGHT.md` and `sign-defs.ts` name the planet **Baddlar**.       | Unresolved |
| Tone and mission     | `intro-story.ts` is grim military survival (anti-matter bomb, suicide pill); `ART-DIRECTION.md` and surface signs are hopeful.      | Unresolved |
| Origin of MegaCorp   | `intro-story.ts` treats MegaCorp as an Earth weapons lab; `SPACEFLIGHT.md` places it beside Baddlar Spaceport as a salvage dungeon. | Unresolved |
| Timeline and Year 1  | `intro-story.ts` cites 2000 AD; `WORLD-CLOCK.md` starts at Spring 1, Year 1; `VEHICLES.md` features a 1996 Ford Taurus.             | Unresolved |
| Zyth and alien state | `intro-story.ts` describes an active alien occupation; surface and space lanes are currently peaceful, with only belt raiders.      | Unresolved |

---

## 2. World Pillars: "Future 1992"

The proposed unifying lens is **Future 1992**: an alternate-history retro-future
imagined from 1992, where late-20th-century industrial design—CRT consoles,
chunky beige terminals, gyrojet sidearms, hover-converted family sedans—met
early orbital industry before a catastrophe broke the old order.

### The Collision (Proposed)

- **Proposed reconciliation:** Rather than a purely Earth-bound nuclear war,
  the catastrophe ("the Collision" or "the Great Break") was a cascading
  orbital-and-planetary disaster triggered when MegaCorp's experimental
  antimatter/transit work collided with Zyth interference. Old maps, cities,
  and corporate districts survived in fragments across **Baddlar**, while
  orbital trade collapsed until scavengers reopened the Baddlar Spaceport.
- **Preserved planetary constraints (Established in `docs/SPACEFLIGHT.md`):**
  - **Xennon** remains **Baddlar's moon**—small, metal-rich, gray-violet
    regolith, cratered, with an automated airlock, mining tram, signal relay,
    and two-level mine.
  - **Jenivice** remains **nearly tidally locked**—an amber desert facing the
    star for most of its slow cycle, lavender ice on the cold side, and a
    green jungle twilight belt hosting Sidofanikk's greenhouse and trade stall.

### History, Climate, Aliens, War, and Retro Technology

- **History (Proposed):** Year 1 on the World Clock (`docs/WORLD-CLOCK.md`)
  marks the first spring of the Civic Park compact—the season settlers stopped
  hiding in bunkers and began planting, repairing streetlights, and reopening
  the Baddlar Spaceport.
- **Climate (Established + Proposed):** Baddlar's surface is recovering—teal
  oceans, green valleys, and drinkable park ponds alongside scorched urban
  belts and the Red Flats wasteland (`docs/SPACEFLIGHT.md`,
  `src/engine/core/area-regions.ts`). Jenivice's climate is governed by its
  near-tidal lock, making the twilight greenhouse and meltwater channel vital
  life-support anchors.
- **Aliens and War (Established + Proposed):** The Zyths (`intro-story.ts`)
  nurtured the war and left automated metal servants and mutated fauna in
  MegaCorp's lower decks. In the rebuilding era, the front line has receded:
  the immediate threat is neglected infrastructure, feral machines, and
  opportunistic belt raiders rather than an active extermination campaign.
- **Retro Technology (Established):** Chunky, repairable hardware defines the
  setting—Matter Manipulators, CTDM units, Gyrojet firearms, Keycards,
  Powercells, 1996 Ford Taurus hover-conversions, and six utilitarian civilian
  hulls (`Retrowflex` through `Vyssaro`). Nothing is sleek or disposable;
  everything can be patched, painted, and kept running.

---

## 3. Grief, Recovery, Privacy, and Dedications

Dark War is set after a mass-casualty catastrophe, and its warmth should feel
earned rather than glib.

- **Grief and recovery (Proposed tone guideline):** Acknowledge loss through
  quiet environmental details—mended fences, relit streetlights, a patched
  family sedan kept running because someone cared about it—rather than gore or
  despair. Recovery is collective and practical: cleaning the pond, fixing a
  greenhouse pump, leaving a light on for the next traveler.
- **Privacy (Hard rule):** Do **not** invent private family details, real-world
  biographies, or personal trauma for the player character or real people. All
  named settlers and story figures in this guide are strictly fictional.
- **Dedications (Proposed guideline):** Any in-world memorials or dedications
  (such as a plaque in Civic Park or a ship name) must remain opt-in,
  author-approved, and dignified—never fabricated without explicit creator
  direction.

---

## 4. First Rebuilding Arc: "Lights on the Twilight Belt" (Proposed)

A hopeful, non-linear first story arc linking Baddlar's Civic Park, MegaCorp,
Jenivice, and Xennon. **All new NPCs, quest flags, and endings below are
proposed** unless explicitly marked **Implemented**.

### Cast (Fictional)

- **Marda** (_Implemented_, `src/engine/content/social-defs.ts`): Pragmatic
  settlement builder by MegaCorp. Wants newcomers equipped, safe, and able to
  mend what is broken.
- **Bram** (_Implemented_, `src/engine/content/social-defs.ts`): Caretaker at
  the Park Workshop. Wants Civic Park turned into thriving gardens where
  nothing is wasted.
- **Sera Kael** (_Proposed_): Greenhouse hydrologist at Sidofanikk on Jenivice.
  Motivated by keeping the twilight belt's seedbank alive through Jenivice's
  slow thermal drift.
- **Orin Vess** (_Proposed_): Automated-tram technician at Xennon's airlock.
  Motivated by restoring reliable ceramic shipments to Baddlar without
  over-mining the lower gallery.

### Core Choice and Consequences (Proposed)

Once the player has restored the Sidofanikk Greenhouse pump with a Baddlar
filter kit and recovered machine seals/lunar ceramics across the Baddlar–Xennon
loop, a system-wide shortage forces a decision on where to route the first
rebuilt **Relay Capacitor** salvaged from MegaCorp's early floors:

1. **Choice A — Civic Commons (Garden & Habitat Priority):** Deliver the
   capacitor to **Bram** and **Sera Kael** to stabilize the Sidofanikk
   Greenhouse and expand Civic Park's seed exchange.
   - _Consequences:_ Unlocks expanded crop/meal recipes at the Park Workshop,
     warmer lighting in Civic Park, and favorable Jungle Culture trade bands.
     Xennon's outer tram runs slower until later repairs.
2. **Choice B — Orbital Commons (Transit & Beacon Priority):** Deliver the
   capacitor to **Orin Vess** and **Lantern Relay** to boost the Xennon Signal
   Relay and clear the Meltwater Crossing / shipping-lane beacons.
   - _Consequences:_ Unlocks safer lane guidance, improved Lunar Ceramic and
     Machine Seal trade bands, and faster ship outfitting at Lantern Relay.
     Sidofanikk's greenhouse stays at baseline capacity until later upgrades.

### Two Distinct Endings for Act I (Proposed)

- **Ending 1: "The Green Ring" (Civic Commons route):** Civic Park and
  Sidofanikk celebrate the first full-season harvest. Lanterns line the pond
  bridge, Bram opens a second garden terrace, and Baddlar's rebuilding identity
  centers on home, food, and shared shelter.
- **Ending 2: "The Open Lanes" (Orbital Commons route):** Xennon's signal relay
  locks onto Baddlar and Lantern Relay broadcasts an open-channel welcome.
  Independent traders begin docking at Baddlar Spaceport, and Baddlar's
  rebuilding identity centers on connection, salvage craft, and safe passage.

Both endings are hopeful, keep the world playable afterward, and leave the
other route's infrastructure repairable in post-arc play.

---

## 5. Route Traces from the Playable Starting Area

Both routes begin at `outside/surface` spawn `(12, 58)`
(`src/engine/core/outside-level.ts`). Each step is labeled **Implemented** or
**Proposed**.

### Route A: Civic Park & Ground Rebuilding

1. **Spawn `(12, 58)` → Read Civic Park sign `(13, 58)` & collect Pickaxe
   `(14, 58)`** — _Implemented_ (`outside-level.ts`, `sign-defs.ts`).
2. **Meet Marda `(15, 56)`** — _Implemented_ (`dialogue-defs.ts`): receive
   CTDM, Matter Manipulator, and optional Taurus repair kit.
3. **East to Salvage Yard → Repair & drive the 1996 Ford Taurus** —
   _Implemented_ (`outside-level.ts`, `docs/VEHICLES.md`).
4. **Enter Park Workshop `(57, 56)` → Meet Bram & use Crafting Bench** —
   _Implemented_ (`world-space-content.ts`, `social-defs.ts`, `sign-defs.ts`).
5. **Climb terraced hill → Enter `caves/park-grotto` `(62, 40)` → descend to
   `caves/deep-grotto` → exit to `wasteland/red-flats`** — _Implemented_
   (`outside-level.ts`, `world-space-content.ts`, `area-regions.ts`).
6. **Descend MegaCorp `(16, 44)` → Recover Relay Capacitor & deliver to Bram /
   Sera Kael for Ending 1 ("The Green Ring")** — _Proposed_ (MegaCorp descent
   and salvage caches are _Implemented_; the Relay Capacitor item, Sera Kael,
   and Ending 1 state are _Proposed_).

### Route B: Spaceport & Orbital Rebuilding

1. **Spawn `(12, 58)` → Follow Spaceport wayfinding signs `(9, 58)` and
   `(4, 44)` north past MegaCorp to `(10, 30)` / `(11, 29)`** — _Implemented_
   (`outside-level.ts`, `sign-defs.ts`, `spaceport-world.ts`).
2. **Enter `baddlar-spaceport/terminal` → Buy one of six 100-coin hulls at the
   Shipyard `(15, 11)` & check Freight Desk `(18, 11)`** — _Implemented_
   (`spaceport-world.ts`, `sign-defs.ts`, `docs/SPACEFLIGHT.md`).
3. **Launch into `system/flight` → Fly via Lantern Relay to Jenivice
   (`jenivice/surface`) → Deliver filter kit to Sidofanikk Greenhouse** —
   _Implemented_ (`docs/SPACEFLIGHT.md`, `sign-defs.ts`).
4. **Fly to Baddlar's moon Xennon (`xennon/surface`) → Inspect Mining Tram,
   Signal Relay, and descend `xennon-mine/upper-gallery` /
   `xennon-mine/lower-gallery`** — _Implemented_ (`docs/SPACEFLIGHT.md`,
   `area-regions.ts`, `sign-defs.ts`).
5. **Return with Xennon lunar ceramics to restore Jenivice's Meltwater
   Crossing** — _Implemented_ (`sign-defs.ts`, `docs/SPACEFLIGHT.md`).
6. **Route the MegaCorp Relay Capacitor to Orin Vess & Lantern Relay for
   Ending 2 ("The Open Lanes")** — _Proposed_ (Orin Vess, capacitor routing,
   and Ending 2 state are _Proposed_).

---

## 6. Unresolved Decisions

1. **Intro replacement:** Should `src/client/systems/intro-story.ts` be
   rewritten to match Baddlar and Future 1992, or kept as an archival "old
   broadcast" relic?
2. **Earth vs. Baddlar:** Is Baddlar a renamed/reimagined Earth, a colony world
   cut off during the Collision, or a separate continuity from _Mission
   Thunderbolt_?
3. **L.A.M.B. and the black pill:** Should the anti-matter bomb and suicide
   pill be retired from canon to fit `docs/ART-DIRECTION.md`, or reframed as
   obsolete pre-Collision military folly?
4. **Zyth presence:** Will the Zyths return in a later act as a diplomatic or
   combat faction, or remain an off-stage historical catalyst?
5. **Dedication policy:** Which exact in-world memorials or dedications (if any)
   does the creator want authored?
