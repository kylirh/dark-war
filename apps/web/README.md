# apps/web — static web client (variant 3)

A browser build of Dark War. **Single-player works fully**, and you can **join an
Internet or LAN server by address** (`ws://` / `wss://`). A browser can't host a
game or auto-discover LAN games (no listening sockets / no UDP), so those are
stubbed — see [`../../docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md).

The web build ships the same assets and follows the same canonical visual
direction in [`../../docs/ART-DIRECTION.md`](../../docs/ART-DIRECTION.md).

## Build & run

```bash
npm run build:web          # → apps/web/dist (index.html, game.js, web-shim.js, assets)
# serve the static files any way you like, e.g.:
python3 -m http.server 5180 --directory apps/web/dist
# then open http://localhost:5180
```

## Deployment

Live at **https://darkwar.kylir.com**, published to GitHub Pages from this repo
by [`.github/workflows/deploy-web.yml`](../../.github/workflows/deploy-web.yml)
on every commit that lands on `main`. The workflow type-checks and runs the unit
suite before it builds, so a broken `main` never reaches the public site.

The site is served from the `dark-war` repo's own Pages site rather than from
`kylirh.github.io`: a Pages site can hold exactly one custom domain, and that
one already serves `kylir.com`.

One-time setup, if it ever has to be redone:

- DNS: a `CNAME` record for `darkwar` → `kylirh.github.io.`
- Repo Settings → Pages: source **GitHub Actions**, custom domain
  `darkwar.kylir.com`, Enforce HTTPS once the certificate provisions.

## How it works

- Reuses the **same client bundle** the Electron app ships (`app/game.js`) — the
  client already guards every Electron call with `window.native?.`, so it runs
  fine without a preload.
- `web-shim.js` provides a browser `window.native`: saves go to **IndexedDB**;
  window controls use the **Fullscreen API**; hosting/LAN-discovery are no-ops.
- `scripts/build-web-static.mjs` builds the bundle and assembles the static site.

## Notes

- Full-screen illustrations (title, menu, mission-briefing art) ship as **WebP**
  at quality 88, which is visually indistinguishable from the PNG originals at
  1:1 and about 82% smaller. Keep new illustration art in WebP. The gameplay
  atlas (`sprites.png`) stays PNG — it is sampled pixel-exactly and must not be
  lossily compressed.
- For a public deployment, serve over **HTTPS** and point multiplayer at a
  **`wss://`** server (browsers block mixed `ws://` content on `https://` pages).
  Players enter the full `wss://host` under **Multiplayer → Join by Address**.
- Browsers never let an `https://` page open a `ws://` address on another
  computer. To join a LAN server from a browser, serve this build over plain
  `http://` on the same network.

## Supported browsers

| Browser | Checked version | Result                                                      |
| ------- | --------------- | ----------------------------------------------------------- |
| Chrome  | 159             | Every check passes over `http`/`ws` and `https`/`wss`       |
| Firefox | 162             | Every check passes over `http`/`ws` and `https`/`wss`       |
| Safari  | not yet checked | `check:browser` supports it; expected to work, not promised |

Limitations:

- The game needs WebGL. Without it, it says so.
- Phones and tablets play by touch: hold to walk, tap to talk, read, open or pick
  up, touch an enemy to attack, pinch to zoom. Buttons cover the rest. Key
  bindings and the development prompt still need a keyboard.
- Sound starts after the first tap, click or key press.
- The browser may reserve shortcuts such as `F11`, `Ctrl/Cmd+N` and
  `Ctrl/Cmd+S`. Rebind them, or use the on-screen buttons and menus.
- Clearing site data deletes saves. Safari also deletes them after seven days of
  Safari use without a visit to the site.
- A browser gives a hidden tab no frames, so a solo game pauses there.

## Checking a browser

```bash
npm run build:server && npm run build:web
npm run check:browser -- --browser=chrome    # or firefox, safari
npm run check:browser -- --browser=chrome --soak=30
```

This plays the built client through WebDriver. It covers movement, the camera,
world wrap, pointer, resizing, fullscreen, audio, saving, joining a real server
and recovering from a dropped connection. It needs `chromedriver` or
`geckodriver` on the path (or `--driver=PATH`). Safari needs **Allow remote
automation** in its Developer settings. `--secure` with `--cert` and `--key`
repeats it over `https://` and `wss://`.

## Performance budgets

Investigate a change that crosses one of these. The measured column is a
30-minute Chrome 159 soak on 2026-12-28 at 1280×800, touring the outside and
floors 1, 4 and 6 on a four-core Linux machine with software rendering.

| Measure                                    | Budget | Measured          |
| ------------------------------------------ | ------ | ----------------- |
| Downloaded before the title screen settles | 3 MB   | 2.6 MB            |
| Script, compressed                         | 400 KB | 357 KB            |
| Script time per frame, 95th percentile     | 8 ms   | 2 ms (worst 4.5)  |
| Script heap at any point in the session    | 150 MB | 33–58 MB, no rise |
| Page elements after 30 minutes             | 1,500  | 1,211             |

Frame rate depends on the graphics card, so it has no budget here. Of the
download, 2.0 MB is sound effects, which load in the background.
