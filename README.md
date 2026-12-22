# Dark War

## What is this?

Glad you asked! This is my remake of the classic roguelike Mission Thunderbolt by Dave Scheifler, released in 1992. I loved this game as a kid. This is a love letter to my childhood.

Service with a smile, citizen!

Dark War turns the end of the world into a colorful rebuilding adventure. The
long-term center of play is exploration, repair, gardening, construction,
community, and making strange ruined places feel like home. Combat remains part
of the roguelike inheritance, but the default mood is cheerful, playful, and
hopeful.

Dark War is currently a playable TypeScript/Pixi/Electron roguelike with a pure
shared engine, a desktop client, a static web client, and an authoritative
WebSocket multiplayer server. The game has continuous movement, mouse aiming,
field of view, destructible terrain, generated outside/dungeon levels, a
findable, unlimited CTDM time-dilation device in offline play, data-driven items and
monsters, save slots, LAN hosting/discovery in Electron, and join-by-address
multiplayer.

## Driving on Baddlar

In a fresh game, ask Marda by the MegaCorp entrance for a free hovercar
repair kit. Head east to the salvage yard just west of the Park Workshop.
Stand beside the sea-green 1996 Ford Taurus and press **O** to repair it.
Press **O** again to board.

Use **W/S** for forward and reverse, **A/D** to steer, and **Space** to brake
or drift. Stop on dry ground and press **O** to get out. On LAN the first
player aboard drives. Three passengers can join while the car is stopped.
Collisions can hurt bystanders and damage the car and terrain. If the
Taurus breaks down, Marda can give you another kit.

[Vehicle playtest and recovery instructions](docs/reviews/2026-12-14-vehicle-implementation.md)

## Spaceflight

Follow the signs along the west side of MegaCorp to Baddlar Spaceport.
Right-click the entrance tile to enter the terminal. At the shipyard sign,
buy any of six ships with your starting 100 coins. The nearby freight desk
offers a free first delivery to Jenivice. Salvage caches on the first five
MegaCorp floors can fund more ships.

In flight, use the up and down arrows for thrust, the left and right arrows
to turn, and left Shift to brake. Press M to open the system chart, N to
cycle destinations, and O to land once the beacon clears you. Space fires
your guns, F acquires a missile lock, and Q uses the hull's special ability.
Use the launch console at each destination to board again. In single-player,
the game menu can save your current flight.

[Spaceflight design and validation](docs/SPACEFLIGHT.md)

## Workshop crafting

Inside the Park Workshop, interact with the copper bench beside the garden
beds. The recipe list shows which supplies you have and what each batch makes.
Turn corn and potatoes into Garden Chowder, shape loose stone into placeable
blocks, or turn metal scraps into streetlights and power cells. The bench
supports single-player and multiplayer. Crafted items use the regular inventory,
save, and equipment rules.

## Setup & Installation

### Prerequisites

- **Node.js** (v22.12 or higher; see [`.node-version`](.node-version) for the pinned development version)
- **npm** (comes with Node.js)

### Installation

1. **Clone the repository**

   ```bash
   git clone https://github.com/kylirh/dark-war.git
   cd dark-war
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

## Running the Game

### Development Mode

To build and launch the game in Electron:

```bash
npm run dev
```

To launch the deterministic terrain/elevation development slice directly:

```bash
npm run dev:terrain
```

This will compile TypeScript, bundle assets, and launch the Electron application. The game opens to a main menu where you can start a new game or join/host multiplayer.

### LAN Multiplayer (built-in)

**Share the game you are playing.** In the desktop app, press **Esc → Open to LAN**
while alive and on foot in a solo game. Enter a unique game name and your name,
then select **Start Hosting**. People on your local network can join immediately.
The world runs in real time, even with a menu open. Guests start on the surface.

Shared progress saves separately. Your existing solo slots stay unchanged.
To return, choose **Multiplayer → Host a Game** on the same desktop profile,
enter the same game name, select **Resume Shared World by Name**, then **Start Game**.
The regular **Start Hosting** button in the main menu opens the ordinary LAN room.

**Join a friend.** Choose **Multiplayer → Find Games on LAN** or **Join by IP Address**
(port 7777). Browsers support joining a reachable address only. Hosting and
automatic discovery require the desktop app. Use a trusted network. Closing
the host window ends the session.

### Online Multiplayer (manual server)

For playing across the internet or testing locally:

1. Start the server:

   ```bash
   npm run multiplayer:server
   ```

2. Launch the game in online mode:

   ```bash
   npm run dev:online
   ```

   This connects to `ws://localhost:7777`.

3. For additional clients (without rebuilding):

   ```bash
   npm run online:client
   ```

### Browser Development

```bash
npm run dev:web -- --open
```

Vite serves the game at <http://localhost:5174/>. Edits to the stylesheets in
`app/assets/css` update the running game. When a source edit triggers a full
reload, the browser restores the current single-player run in the same tab and
skips the title and intro screens. A manual refresh works the same way.

This development checkpoint lives in tab-local browser storage, separate from
the game's save slots. It restores the player, world, and simulation state.
Multiplayer sessions remain server-authoritative, and the terrain prototype
starts from its fixture.

### Watch Mode

For active development with auto-rebuild on file changes:

```bash
npm run watch
```

Then in a separate terminal:

```bash
npx electron .
```

### Type Checking

To check TypeScript types without building:

```bash
npm run type-check
```

### Testing

Unit tests (Vitest) cover the game logic, networking, and map systems:

```bash
npm test            # run once
npm run test:watch  # watch mode
```

## Building Distributables

To create standalone executables for macOS, Windows, and Linux:

```bash
npm run build
```

This creates distributable packages in the `dist/` directory:

- **macOS**: `.dmg` and `.zip`
- **Windows**: `.exe` installer and `.zip`
- **Linux**: `.AppImage`

### Other build variants

One shared engine drives four variants (see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)):

```bash
npm run build         # ① Electron desktop client (above)
npm run server:start  # ② headless dedicated server  (apps/server)
npm run build:web     # ③ static web client → apps/web/dist  (apps/web)
                      # ④ arcade cabinet — scaffolded (apps/arcade), built last
```

The web client is single-player plus join-a-server-by-address; it can't host or
auto-discover LAN games (a browser has no listening/UDP sockets).

## Terrain and World Foundation

The completed world and terrain foundation provides compositional semantic
tile layers, authored elevation, static water, automatic visual resolution,
portal-linked interiors/caves, and a reproducible Aseprite + Tiled workflow.
Procedural and handcrafted content compile into the same semantic model so they
meet without graphical or gameplay seams.

See [`docs/TERRAIN-AND-WORLD.md`](docs/TERRAIN-AND-WORLD.md) for the accepted
design and [`docs/ROADMAP.md`](docs/ROADMAP.md) for the completed milestones and
future handoffs. Dark War is unreleased; old saves, worlds, and multiplayer
protocol versions are intentionally unsupported.

## Farming

New surface games start with a hoe, a twelve-pour watering can, corn seeds, and
seed potatoes in hotbar slots 5–8. Select the hoe and left-click nearby level
grass or dirt. Select a seed and left-click the empty tilled plot to plant it.

With the watering can selected, outlined plots within six tiles can be watered
with a left click. Stand next to a shore and click adjacent water or press your
Reload binding (R by default) to refill. Watered soil darkens. Each pour keeps a
plot wet for 20 active simulation seconds, and growing plants wilt after 40
consecutive dry seconds. Offline pauses and inactive planes freeze farming time.

Right-click a crop to walk up and harvest it when ripe. Ripe crops wait for you.
Corn and potatoes each yield three harvests, with a chance of returning a seed
each time. Select produce and left-click to eat it for health. Clear living or
dead plants with the hoe, pickaxe, or Matter Manipulator.

Single-player saves retain farm plots and growth. Multiplayer hosts checkpoint
farmed rooms and resume them under the same room name. Headless hosts can set
`DARK_WAR_ROOM_SAVES` to select the checkpoint directory (default
`.dark-war-room-saves` in the working directory). LAN hosts use the app's user
data directory. To regenerate only the cultivation sprites, run
`node tools/gen-spritesheet.mjs --farming-only`.

## Building with the Matter Manipulator

After Marda gives you the tool, press **F** to equip it and **Q** to cycle
Mine, Build and Dismantle. You can also click a mode in the palette.

- **Mine** by holding left click and dragging. Shift-click to place the
  selected material, or use **[** and **]** to lower and raise terrain.
- **Build** on the surface. Choose a blueprint with **Z**, **X** or the
  wheel. **R** cycles the shed through four rotations and their reflections.
  Aim within six tiles. Green cells are available and red cells are blocked.
  Check the reason in the preview. Left-click when the entire grid is green.
- **Dismantle** by clicking a highlighted structure. On LAN, anyone can
  dismantle a shared build. The player doing the work gets all the materials
  back and needs room for them.

Right-click or Escape returns from Build or Dismantle to Mine. Press **F**
to stow the tool. Your preview stays private in multiplayer.

| Blueprint     | Materials         | Use                                                        |
| ------------- | ----------------- | ---------------------------------------------------------- |
| Crafting shed | 2 trees           | Stow the tool and right-click the bench to craft.          |
| Sunrise tower | 6 building blocks | A 1,440-pixel landmark on a 3×3 foundation.                |
| Cloud cedar   | 1 tree            | A tall ornamental tree that occupies a single ground tile. |

## Project Structure

```
dark-war/
├── app/                      # Electron build output (HTML, bundled JS, assets)
├── apps/                     # Per-variant homes (electron, web, server, arcade)
├── assets-src/               # Aseprite/Tiled sources, palettes, and art references
├── electron/                 # Electron main process, preload, server manager
├── server/                   # Authoritative multiplayer server
├── src/                      # TypeScript source, split by package boundary:
│   ├── engine/               # Pure core — NO DOM/Pixi/Electron/ws/node
│   │                         #   (types, config, content, core, entities,
│   │                         #    systems/{simulation,physics,fov}, utils)
│   ├── client/               # Presentation — main.ts + systems/ (renderer, input, UI)
│   └── net/                  # Multiplayer client, protocol version, delta encoding
├── tools/                    # Asset generation, conversion, and validation
└── docs/                     # Canonical architecture and execution plans
```

## Controls

Every game keyboard action is configurable in **Settings → Keyboard Bindings**,
including menu/dialogue navigation, all 12 hotbar slots, modifier shortcuts,
speech/thought, terrain editing, and the development prompt. Click a binding and
press the new key or chord; click it again to cancel. Conflicting bindings swap.
Ctrl and Command share the portable “Ctrl / Cmd” modifier. Standard text editing,
Tab focus navigation, native button activation, and OS shortcuts remain native.

| Default                     | Action                                                            |
| --------------------------- | ----------------------------------------------------------------- |
| WASD                        | Move in eight directions                                          |
| Mouse / left click          | Aim / use selected equipment                                      |
| Right click                 | Walk to and interact with the target                              |
| Shift+left click            | Place selected material with the Matter Manipulator               |
| Mouse wheel                 | Cycle inventory slots                                             |
| 1–9, 0, -, =                | Select hotbar slots 1–12                                          |
| O                           | Interact with doors, characters, or signs in the facing direction |
| G / R / H                   | Pick up / reload / toggle rest                                    |
| T / Shift+T                 | Speak / think                                                     |
| C / F                       | Toggle CTDM / Matter Manipulator                                  |
| [ / ]                       | Lower / raise terrain with the Matter Manipulator                 |
| Q                           | Cycle Matter Manipulator modes                                    |
| Z / X or wheel              | Previous / next blueprint in Build mode                           |
| R                           | Rotate or reflect the crafting shed in Build mode                 |
| E / Escape                  | Inventory / game menu or back/cancel                              |
| Alt+1 / Alt+2 / Alt+3       | Inventory / settings / game tabs while the panel is open          |
| Ctrl/Cmd+S / O / N          | Save / load / new game                                            |
| Arrow keys / Enter / Delete | Navigate menus and dialogue / confirm / delete selected save      |
| F11                         | Toggle full screen                                                |
| /                           | Open development commands                                         |

**World interaction:** Right-click a sign, character, door, or staircase to walk
over and use it. Interact (`O` by default) works from beside the target. Use
Back/Cancel, Confirm, or Close to dismiss the sign reader.

**Inventory:** Drag between slots in the inventory or hotbar to rearrange items.
Release over empty space to toss the item or stack nearby, or release over Trash
to destroy it. The hotbar shows Trash while dragging. Right-click a tossed item
or press Pick Up (`G` by default) near it to collect it again.

**Development commands:** Press `/` to open the panel along the bottom of the
game. Use `/help` for commands, Enter to run, Up/Down to recall previous
commands, and Tab to complete a unique name. Expand with **+** and dismiss
with Escape. Gameplay messages appear briefly in the lower-left corner.

- `/godmode [on|off|toggle]` — invulnerability; server-authoritative online.
- `/time <dawn|day|dusk|night>` — skip ahead to the next phase (offline only).
- `/fog [on|off|toggle]` — fog of war; `off` reveals the level (offline only).
- `/debug [on|off|toggle]` — diagnostic logging.
- `/console [open|close]` — Electron developer tools; browser builds explain how to open browser tools.
- `/profile <start|stop|status>` — bounded frame-interval sampling, mean/p95 milliseconds and average FPS. Close the prompt to play during capture; use the developer console for CPU profiling.
- `/transitions [toggle]` — terrain transition comparison, in `npm run dev:terrain` only.

Development modes are session controls, separate from settings. God mode and fog
commands default to toggle; debug defaults to toggle; console defaults to open.

## Technologies

- **Electron** — Cross-platform desktop application
- **Pixi.js** — Hardware-accelerated 2D rendering with interpolation
- **rot.js** — Roguelike toolkit (PreciseShadowcasting FOV)
- **detect-collisions** — Continuous collision detection
- **TypeScript** — Type-safe game logic
- **Vite** — Fast build tooling

## Further Reading

See [docs/ART-DIRECTION.md](docs/ART-DIRECTION.md) for the canonical visual and
emotional direction, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for current
system boundaries, [docs/TERRAIN-AND-WORLD.md](docs/TERRAIN-AND-WORLD.md) for the
approved world design, and [docs/ROADMAP.md](docs/ROADMAP.md) for the execution
sequence.
