# Dead code and asset audit: 2026-12-28

Closes the audit in [#503](https://github.com/kylirh/dark-war/issues/503).
Starting main: `8161bbf`.

## How candidates were found

- Import graph from the client, server and Electron entry points (knip).
- Every class member, enum value and interface field checked for references
  outside tests with the TypeScript language service, then searched by name.
- CSS class names compared with string literals in the client and `app/index.html`.
- Every file in `app/assets` compared with source, stylesheet and sound IDs.
- Native bridge methods traced from preload to handler to caller.
- Markdown links, paths and npm script names checked against the tree.

## Removed

| Area          | Removed                                                                                                                                             | Evidence                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Engine        | Unused inventory, repair and prefab-list helpers, `FlatTileSource.raw`, `PLAYER_WALK_FRAMES`, never-set `spriteKey` and `oneWay`, `FlightDock` type | No caller, or called only by their own tests                                               |
| Client        | Unused getters and methods on sound, music, callout composer, alert queue and multiplayer client                                                    | No caller                                                                                  |
| Native bridge | Single-file save, server status, server-exited and second About channels                                                                            | No renderer caller, or never sent                                                          |
| Server        | The `set_name` message                                                                                                                              | No client sent it. Names arrive in the connection URL                                      |
| Engine flags  | `WorldPlane.destructible` and its cached bit                                                                                                        | Read only by its own test                                                                  |
| Styles        | 73 rules and their unused variables                                                                                                                 | No matching element. Menu and settings computed styles are unchanged                       |
| Fonts, icons  | Two unused families, a loose TTF, two overridden WOFF copies, nine icons, one placeholder avatar                                                    | Unreferenced or overridden. One font URL and one icon URL already pointed at missing files |
| Dependencies  | `@types/rot-js`                                                                                                                                     | `rot-js` ships its own types                                                               |
| Build         | Node 18 crypto polyfill, compiler output written to `dist/`                                                                                         | Node 22.12 is the minimum. Nothing read the emitted files                                  |

The old single-file save on disk (`darkwar-save.json`) is not deleted. The game
stopped reading it before this audit.

## Moved, not deleted

35 finished sounds with no cue moved from `app/assets/sounds/` to
`assets-src/sounds/`. They no longer ship, and that folder's README explains how
to bring one back.

## Kept on purpose

- `apps/arcade`, `docs/reviews`, `docs/adr` and `.jules`: planned hardware and history.
- `assets-src/legacy`, `references` and `production`: authoring sources.
- `tools/spaceflight-*`, `tools/vehicle-practice.*` and `tools/remove-chroma.mjs`:
  manual tools named in the docs or run by hand.
- The terrain prototype: reached through `npm run dev:terrain`.
- `reachableFloorCount`, `FlatTileSource`, `saveRoomCheckpoint`,
  `Physics.getSystem` and `AlertQueue.getMessages`:
  test support for production behavior.
- Exported types used only in their own file: harmless, and useful to callers.

## Size

| Output                      |     Before |      After |
| --------------------------- | ---------: | ---------: |
| `app/game.js`               |  1,182,027 |  1,180,935 |
| `app/server-bundle.js`      |  1,085,913 |  1,084,927 |
| Static web build, all files | 11,045,699 | 10,501,731 |

Sizes are bytes.

## Checks that keep it this way

- `src/asset-references.test.ts` fails on a missing asset or a shipped file that
  nothing loads. Asset paths must be written out in full, so one missing file
  in a numbered set cannot hide behind the others.
- `noUnusedLocals` and `noUnusedParameters` are on for the client and server.

## Second review

Gemini reviewed the first version and found the `set_name` handler, the
overridden fonts, the unread destructible flag, several leftovers and gaps in
the asset test. All were corrected.
