#!/usr/bin/env node
/**
 * Play the built web client in a real browser and report what worked.
 *
 *   npm run build:web
 *   npm run check:browser -- --browser=chrome            # needs chromedriver
 *   npm run check:browser -- --browser=firefox           # needs geckodriver
 *   npm run check:browser -- --browser=safari            # macOS safaridriver
 *
 * Options: --driver=PATH, --binary=PATH, --out=DIR (report and screenshots),
 * --secure (HTTPS page with a wss:// server; needs --cert and --key),
 * --soak=MINUTES (play continuously and sample frame times and heap),
 * --size=WIDTHxHEIGHT, --headed.
 *
 * Speaks the W3C WebDriver protocol directly so that the same steps drive every
 * browser, Safari included, without adding a dependency. The page is served
 * with gzip, matching GitHub Pages, and with a small probe that records errors,
 * frame intervals and audio state. The probe never ships.
 */
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { WebSocket } from "ws";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const DIST = join(ROOT, "apps", "web", "dist");
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...value] = arg.replace(/^--/, "").split("=");
    return [key, value.length ? value.join("=") : true];
  }),
);
const browserName = args.browser ?? "chrome";
const outDir = args.out ?? join(tmpdir(), `dark-war-browser-${browserName}`);
const [viewWidth, viewHeight] = String(args.size ?? "1280x800")
  .split("x")
  .map(Number);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs in the page before the game bundle. */
function probe() {
  const data = (window.__probe = {
    errors: [],
    frames: [],
    work: [],
    recording: false,
    audio: [],
  });
  addEventListener(
    "error",
    (event) =>
      data.errors.push(
        event.message ||
          `failed to load ${event.target?.currentSrc || event.target?.src || event.target?.href}`,
      ),
    true,
  );
  addEventListener("unhandledrejection", (event) =>
    data.errors.push(`unhandled rejection: ${event.reason}`),
  );
  const NativeContext = window.AudioContext;
  if (NativeContext)
    window.AudioContext = class extends NativeContext {
      constructor(...options) {
        super(...options);
        data.audio.push(this);
      }
    };
  // Time spent inside animation callbacks is comparable across machines whose
  // compositors run at different rates.
  const request = window.requestAnimationFrame.bind(window);
  let previous;
  window.requestAnimationFrame = (callback) =>
    request((now) => {
      const start = performance.now();
      callback(now);
      if (!data.recording) return void (previous = undefined);
      data.work.push(performance.now() - start);
      if (previous !== undefined && now > previous)
        data.frames.push(now - previous);
      previous = now;
    });
}

const TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".ogg": "audio/ogg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".webp": "image/webp",
};
const COMPRESSED = new Set([".css", ".html", ".js", ".json", ".svg", ".ttf"]);

/** Serve the static build, counting the bytes a visitor would download. */
async function serveSite(tls) {
  const transferred = new Map();
  const handler = (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    const file = normalize(
      join(DIST, path.endsWith("/") ? `${path}index.html` : path),
    );
    if (!file.startsWith(DIST + sep) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    const extension = extname(file);
    let body = readFileSync(file);
    if (path === "/")
      body = Buffer.from(
        body
          .toString()
          .replace("<head>", `<head><script>(${probe})()</script>`),
      );
    const headers = {
      "Content-Type": TYPES[extension] ?? "application/octet-stream",
      "Cache-Control": "max-age=600",
    };
    // Media elements, Safari's above all, expect byte ranges to be honored.
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    let status = 200;
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(Number(range[2] || Infinity), body.length - 1);
      headers["Content-Range"] = `bytes ${start}-${end}/${body.length}`;
      body = body.subarray(start, end + 1);
      status = 206;
    } else if (COMPRESSED.has(extension)) {
      body = gzipSync(body);
      headers["Content-Encoding"] = "gzip";
    }
    headers["Accept-Ranges"] = "bytes";
    headers["Content-Length"] = body.length;
    transferred.set(path, (transferred.get(path) ?? 0) + body.length);
    response.writeHead(status, headers).end(body);
  };
  const server = tls
    ? https.createServer(tls, handler)
    : http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    transferred,
    origin: `${tls ? "https" : "http"}://localhost:${server.address().port}`,
  };
}

/** A relay in front of the game server whose connections can be cut. */
async function relay(targetPort, tls) {
  const open = new Set();
  let refusing = false;
  const accept = (socket) => {
    if (refusing) return void socket.destroy();
    const upstream = net.connect(targetPort, "127.0.0.1");
    open.add(socket);
    socket.on("close", () => {
      open.delete(socket);
      upstream.destroy();
    });
    upstream.on("close", () => socket.destroy());
    socket.on("error", () => {});
    upstream.on("error", () => {});
    socket.pipe(upstream).pipe(socket);
  };
  let server;
  if (tls) {
    const { createServer } = await import("node:tls");
    server = createServer(tls, accept);
  } else server = net.createServer(accept);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    port: server.address().port,
    cut() {
      refusing = true;
      for (const socket of open) socket.destroy();
    },
    restore() {
      refusing = false;
    },
  };
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

const children = new Set();
function run(command, commandArgs, options = {}) {
  const child = spawn(command, commandArgs, { stdio: "pipe", ...options });
  child.log = "";
  const append = (chunk) => (child.log = (child.log + chunk).slice(-20000));
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  child.on("error", append);
  children.add(child);
  child.on("exit", () => children.delete(child));
  return child;
}

/** Minimal W3C WebDriver session. */
class Browser {
  errors = [];

  static async open() {
    const port = await freePort();
    const driver = {
      chrome: ["chromedriver", [`--port=${port}`]],
      firefox: ["geckodriver", ["--port", String(port)]],
      safari: ["safaridriver", ["-p", String(port)]],
    }[browserName];
    if (!driver) throw new Error(`Unknown browser: ${browserName}`);
    const child = run(args.driver ?? driver[0], driver[1]);
    const browser = new Browser();
    browser.base = `http://127.0.0.1:${port}`;
    const headless = !args.headed;
    const capabilities = {
      chrome: {
        "goog:chromeOptions": {
          ...(args.binary && { binary: args.binary }),
          args: [
            ...(headless ? ["--headless=new"] : []),
            // Containers run as root, where Chrome's sandbox cannot start.
            ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
            "--enable-precise-memory-info",
          ],
        },
      },
      firefox: {
        "moz:firefoxOptions": {
          ...(args.binary && { binary: args.binary }),
          args: headless ? ["-headless"] : [],
        },
      },
      safari: {},
    }[browserName];
    for (let attempt = 0; ; attempt++) {
      try {
        const created = await browser.call("POST", "/session", {
          capabilities: {
            alwaysMatch: {
              browserName,
              ...(args.secure && { acceptInsecureCerts: true }),
              ...capabilities,
            },
          },
        });
        browser.base += `/session/${created.sessionId}`;
        browser.version = created.capabilities.browserVersion;
        browser.platform = created.capabilities.platformName;
        return browser;
      } catch (error) {
        if (!error.unreachable || attempt > 50)
          throw new Error(`${error.message}\n${child.log}`);
        await sleep(200);
      }
    }
  }

  async call(method, path, body) {
    let response;
    try {
      response = await fetch(this.base + path, {
        method,
        ...(body && { body: JSON.stringify(body) }),
        headers: { "Content-Type": "application/json" },
      });
    } catch (cause) {
      throw Object.assign(new Error(`${path}: ${cause}`), {
        unreachable: true,
      });
    }
    const { value } = await response.json();
    if (value?.error)
      throw new Error(`${path}: ${value.error}: ${value.message}`);
    return value;
  }

  async go(url) {
    await this.collectErrors();
    await this.call("POST", "/url", { url });
  }
  /** Keep the errors of the current page, which navigating would discard. */
  async collectErrors() {
    const errors = await this.eval("() => window.__probe?.errors ?? []");
    this.errors.push(...errors);
  }
  eval(source, ...values) {
    return this.call("POST", "/execute/sync", {
      script: `return (${source}).apply(null, arguments)`,
      args: values,
    });
  }
  async waitFor(source, what, timeout = 15000) {
    const end = Date.now() + timeout;
    for (;;) {
      const value = await this.eval(source);
      if (value) return value;
      if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
      await sleep(100);
    }
  }
  async find(selector) {
    const found = await this.call("POST", "/element", {
      using: "css selector",
      value: selector,
    });
    return found[ELEMENT];
  }
  async click(selector) {
    await this.call("POST", `/element/${await this.find(selector)}/click`, {});
  }
  async type(selector, text) {
    const id = await this.find(selector);
    await this.call("POST", `/element/${id}/clear`, {});
    await this.call("POST", `/element/${id}/value`, { text });
  }
  /** Hold every key in `keys` together for `ms`. */
  hold(keys, ms) {
    return this.call("POST", "/actions", {
      actions: [
        {
          type: "key",
          id: "keyboard",
          actions: [
            ...keys.map((value) => ({ type: "keyDown", value })),
            { type: "pause", duration: ms },
            ...keys.map((value) => ({ type: "keyUp", value })),
          ],
        },
      ],
    });
  }
  /** Move to a viewport point, optionally pressing a button there. */
  pointer(x, y, button) {
    return this.call("POST", "/actions", {
      actions: [
        {
          type: "pointer",
          id: "mouse",
          parameters: { pointerType: "mouse" },
          actions: [
            {
              type: "pointerMove",
              x: Math.round(x),
              y: Math.round(y),
              duration: 50,
            },
            ...(button === undefined
              ? []
              : [
                  { type: "pointerDown", button },
                  { type: "pause", duration: 60 },
                  { type: "pointerUp", button },
                ]),
          ],
        },
      ],
    });
  }
  async resize(width, height) {
    // A window rect includes browser chrome, so correct it to the viewport.
    await this.call("POST", "/window/rect", { width, height });
    await sleep(150);
    const [w, h] = await this.eval("() => [innerWidth, innerHeight]");
    await this.call("POST", "/window/rect", {
      width: width + width - w,
      height: height + height - h,
    });
    await sleep(300);
    return this.eval("() => [innerWidth, innerHeight]");
  }
  async screenshot(name) {
    const png = await this.call("GET", "/screenshot");
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(png, "base64"));
  }
  close() {
    return this.call("DELETE", "").catch(() => {});
  }
}

/** A scripted second player speaking the game's own protocol. */
class Partner {
  constructor(port) {
    this.socket = new WebSocket(
      `ws://127.0.0.1:${port}/?room=default&name=Partner`,
    );
    this.socket.on("error", () => {});
    this.socket.on("message", (raw, binary) => {
      if (binary) return;
      const message = JSON.parse(raw.toString());
      if (message.type === "welcome") this.id = message.playerId;
      if (message.type === "lobby_update") this.players = message.players;
      if (message.type === "state_full") this.state = message.state;
    });
  }
  send(message) {
    this.socket.send(JSON.stringify(message));
  }
  async until(test, what) {
    for (let i = 0; i < 100; i++) {
      if (test(this)) return;
      await sleep(100);
    }
    throw new Error(`Partner timed out waiting for ${what}`);
  }
}

const results = [];
let browser;
async function check(name, action) {
  const start = Date.now();
  try {
    const detail = await action();
    results.push({ name, ok: true, detail });
    console.log(`  ok    ${name}${detail ? `: ${detail}` : ""}`);
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
    console.log(`  FAIL  ${name}: ${error.message}`);
    await browser.screenshot(`failed-${results.length}`).catch(() => undefined);
  }
  results.at(-1).ms = Date.now() - start;
}
function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const player = () =>
  browser.eval(`() => {
    const state = darkWarApp.game.getState(), p = state.player;
    return { x: p.worldX, y: p.worldY, hp: p.hp, id: p.id, depth: state.depth,
      width: state.mapWidth * 32, height: state.mapHeight * 32 };
  }`);
const alerts = () =>
  browser.eval(
    `() => document.getElementById("alert-overlay").textContent.trim()`,
  );

async function startSolo(origin) {
  await browser.go(`${origin}/?skipTitle=1`);
  await browser.waitFor(
    "() => !!window.darkWarApp?.game?.getState()?.player",
    "the game to start",
  );
  await sleep(500);
}

/** Put the player on open ground so that movement checks are repeatable. */
const place = (x, y) =>
  browser.eval(
    `(x, y) => {
      const state = darkWarApp.game.getState(), p = state.player;
      const w = state.mapWidth, h = state.mapHeight;
      const clear = (cx, cy) => {
        for (let dx = -3; dx <= 3; dx++) for (let dy = -1; dy <= 1; dy++)
          if (!state.tiles.passable((cx + dx + w) % w, (cy + dy + h) % h)) return false;
        return true;
      };
      for (let r = 0; r < h; r++) for (const cy of [y - r, y + r]) {
        const row = (cy + h) % h;
        if (!clear(x, row)) continue;
        p.worldX = x * 32 + 16; p.worldY = row * 32 + 16;
        return true;
      }
      return false;
    }`,
    x,
    y,
  );

async function soloChecks(site) {
  await check("title, main menu and audio unlock", async () => {
    await browser.go(`${site.origin}/`);
    await browser.waitFor(
      "() => !!document.querySelector('.title-screen')",
      "the title screen",
    );
    await sleep(1000);
    await browser.hold([" "], 60);
    await browser.waitFor(
      "() => document.body.classList.contains('main-menu-active')",
      "the main menu",
    );
    await browser.pointer(5, 300, 0);
    const audio = await browser.waitFor(
      `() => {
        const states = __probe.audio.map((context) => context.state);
        return states.includes("running") && states.join();
      }`,
      "running audio",
    );
    await browser.screenshot("menu");
    return `audio ${audio}`;
  });

  await check("sound effects decode", async () => {
    const outcome = await browser.eval(`() => new Promise((resolve) => {
      const names = ["reload", "laser-4", "explosion-lamb"], result = {};
      let left = names.length;
      for (const name of names) {
        const audio = new Audio("assets/sounds/" + name + ".ogg");
        const done = (value) => { result[name] = value; if (!--left) resolve(result); };
        audio.addEventListener("canplaythrough", () => done("ok"), { once: true });
        audio.addEventListener("error", () => done("error " + audio.error?.code), { once: true });
        audio.load();
      }
      setTimeout(() => resolve({ ...result, timeout: true }), 6000);
    })`);
    expect(
      Object.values(outcome).filter((value) => value === "ok").length === 3,
      JSON.stringify(outcome),
    );
  });

  await check("solo game starts", async () => {
    await startSolo(site.origin);
    const { depth, hp } = await player();
    expect(depth === 0 && hp > 0, "unexpected first level");
    await browser.screenshot("solo");
  });

  await check("keyboard movement and camera follow", async () => {
    expect(await place(40, 30), "no open ground");
    await sleep(700);
    const before = await player();
    await browser.hold(["d"], 700);
    await sleep(100);
    const after = await player();
    const moved = after.x - before.x;
    expect(moved > 32, `moved ${moved.toFixed(1)}px`);
    await sleep(900);
    const offset = await browser.eval(`() => {
      const camera = darkWarApp.renderer.getCameraTopLeft();
      const zoom = darkWarApp.renderer.getScale?.() ?? 2;
      const canvas = document.getElementById("game");
      return Math.abs(darkWarApp.game.getState().player.worldX
        - (camera.x + canvas.width / zoom / 2));
    }`);
    expect(offset < 96, `camera is ${offset.toFixed(0)}px from the player`);
    return `moved ${moved.toFixed(0)}px`;
  });

  await check("world wraps at the edge", async () => {
    const { width } = await player();
    expect(await place(0, 30), "no open edge");
    await browser.eval(
      "() => { darkWarApp.game.getState().player.worldX = 20; }",
    );
    await sleep(700);
    await browser.hold(["a"], 600);
    const { x } = await player();
    expect(x > width / 2, `x is ${x.toFixed(0)}`);
    await browser.screenshot("wrap");
    return `x ${x.toFixed(0)} of ${width}`;
  });

  await check("pointer aims where it points", async () => {
    await place(40, 30);
    await sleep(900);
    const [w, h] = await browser.eval("() => [innerWidth, innerHeight]");
    const [x, y] = [Math.round(w * 0.7), Math.round(h * 0.4)];
    await browser.pointer(x, y);
    await sleep(100);
    const error = await browser.eval(
      `(x, y) => {
        const mouse = darkWarApp.mouseTracker;
        const a = mouse.getWorldPosition(), b = mouse.worldFromClientPoint(x, y);
        return Math.hypot(a.x - b.x, a.y - b.y);
      }`,
      x,
      y,
    );
    expect(error < 2, `pointer is ${error.toFixed(1)} world px off`);
    const cursor = await browser.eval(
      "() => getComputedStyle(document.getElementById('game')).cursor",
    );
    return `cursor ${cursor.slice(0, 40)}`;
  });

  await check("viewport resizes with the window", async () => {
    const sizes = [];
    for (const [width, height] of [
      [900, 640],
      [viewWidth, viewHeight],
    ]) {
      await browser.resize(width, height);
      const box = await browser.eval(`() => {
        const canvas = document.getElementById("game");
        const rect = canvas.getBoundingClientRect();
        return { w: canvas.width, h: canvas.height, cssW: rect.width, cssH: rect.height,
          overflow: document.documentElement.scrollWidth - innerWidth, iw: innerWidth };
      }`);
      expect(box.overflow <= 0, `page overflows by ${box.overflow}px`);
      expect(
        Math.abs(box.w / box.cssW - box.h / box.cssH) < 0.02,
        `canvas is stretched: ${JSON.stringify(box)}`,
      );
      sizes.push(`${box.iw}: canvas ${box.w}x${box.h}`);
    }
    return sizes.join(", ");
  });

  await check("fullscreen toggles", async () => {
    await browser.click("#retro-btn-fullscreen");
    await browser.waitFor(
      "() => !!(document.fullscreenElement ?? document.webkitFullscreenElement)",
      "fullscreen",
      5000,
    );
    await sleep(800);
    // The window frame hides in fullscreen, so leave with the F11 shortcut.
    await browser.hold(["\uE03B"], 60);
    await browser.waitFor(
      "() => !(document.fullscreenElement ?? document.webkitFullscreenElement)",
      "windowed mode",
      5000,
    );
    await sleep(800);
  });

  await check("map opens", async () => {
    const drawn = await browser.eval(`() => {
      const canvas = document.getElementById("world-map-canvas");
      const box = canvas.getBoundingClientRect();
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i + 3]) colors.add(pixels[i] + "," + pixels[i + 1] + "," + pixels[i + 2]);
      return { width: box.width, colors: colors.size };
    }`);
    expect(drawn.width > 0 && drawn.colors > 2, JSON.stringify(drawn));
    return `${drawn.colors} colors`;
  });

  await check("saves from the old storage carry over", async () => {
    const outcome = await browser.eval(`async () => {
      const request = indexedDB.deleteDatabase("dark-war");
      await new Promise((resolve) => (request.onsuccess = resolve));
      localStorage.setItem("dark-war:save:3", "old save");
      const { data } = await native.saveReadSlot(3);
      const left = localStorage.getItem("dark-war:save:3");
      await native.saveDeleteSlot(3);
      return { data, left };
    }`);
    expect(
      outcome.data === "old save" && outcome.left === null,
      JSON.stringify(outcome),
    );
  });

  await check("save, reload and restore", async () => {
    await place(50, 40);
    await sleep(300);
    await browser.eval("() => { void darkWarApp.handleSave(); }");
    await browser.waitFor(
      "() => !!document.querySelector('[data-save-slot=\"0\"]')",
      "save slots",
    );
    await browser.click('[data-save-slot="0"]');
    await browser.waitFor(
      `() => native.saveReadSlot(0).then(({ data }) => !!data)`,
      "the save",
    );
    const saved = await player();
    await browser.go(`${site.origin}/?skipTitle=1&showMenu=1`);
    await browser.waitFor(
      "() => !!window.darkWarApp?.continueEnabled",
      "the Load option",
    );
    await browser.eval("() => { darkWarApp.launchGame('load'); }");
    await browser.waitFor(
      "() => !!document.querySelector('[data-save-slot=\"0\"]:not([disabled])')",
      "the saved slot",
    );
    await browser.click('[data-save-slot="0"]');
    await browser.waitFor(
      "() => !!window.darkWarApp?.game?.getState()?.player",
      "the restored game",
    );
    await sleep(600);
    const restored = await player();
    const drift = Math.hypot(restored.x - saved.x, restored.y - saved.y);
    expect(drift < 64, `player moved ${drift.toFixed(0)}px`);
    const bytes = await browser.eval(
      "() => native.saveReadSlot(0).then(({ data }) => data.length)",
    );
    return `${(bytes / 1024).toFixed(0)} KB per save`;
  });

  await check("every slot holds a long game", async () => {
    // Saves reach about 2 MB after ten levels. Slot 0 keeps the real one.
    const outcome = await browser.eval(`async () => {
      const data = "x".repeat(2 << 20), failed = [];
      for (let slot = 1; slot < 8; slot++) {
        const { ok, error } = await native.saveWriteSlot(slot, data);
        if (!ok) failed.push(error);
      }
      const { saves } = await native.saveList();
      for (let slot = 1; slot < 8; slot++) await native.saveDeleteSlot(slot);
      return { failed, sizes: saves.map((save) => save.data.length) };
    }`);
    expect(
      !outcome.failed.length && outcome.sizes.length === 8,
      JSON.stringify(outcome),
    );
  });

  await check("full storage says so and keeps the old save", async () => {
    const outcome = await browser.eval(`async () => {
      const before = (await native.saveReadSlot(0)).data;
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
      await darkWarApp.saveSlotDialog.open("save");
      document.querySelector('[data-save-slot="1"]').click();
      await new Promise((resolve) => setTimeout(resolve, 500));
      IDBObjectStore.prototype.put = put;
      const message = document.getElementById("save-slot-status").textContent;
      darkWarApp.saveSlotDialog.close();
      return { intact: (await native.saveReadSlot(0)).data === before, message };
    }`);
    expect(outcome.intact, "the old save was lost");
    expect(/storage is full/.test(outcome.message), outcome.message);
  });

  await check("graphics return after the GPU resets", async () => {
    const colors = `async () => {
      const url = await darkWarApp.renderer.capturePlayerSnapshot(darkWarApp.game.getState(), 4);
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 320;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, 320, 320), seen = new Set();
      for (let i = 0; i < data.length; i += 4)
        seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      return seen.size;
    }`;
    const before = await browser.eval(colors);
    await browser.eval(`async () => {
      const canvas = document.getElementById("game");
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      const lose = gl.getExtension("WEBGL_lose_context");
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      lose.loseContext();
      await wait(500);
      lose.restoreContext();
      await wait(1000);
    }`);
    const after = await browser.eval(colors);
    expect(after > before / 2, `${before} colors before, ${after} after`);
    return `${after} colors`;
  });
}

function startGameServer(port, saves) {
  const child = run(
    process.execPath,
    [join(ROOT, "app", "server-bundle.js"), `--port=${port}`],
    { env: { ...process.env, DARK_WAR_ROOM_SAVES: saves } },
  );
  return child;
}

async function multiplayerChecks(site, tls) {
  const saves = mkdtempSync(join(tmpdir(), "dark-war-rooms-"));
  const port = await freePort();
  startGameServer(port, saves);
  const link = await relay(port, tls);
  const address = `${tls ? "wss" : "ws"}://localhost:${link.port}`;
  let partner;
  try {
    await sleep(1500);
    const soloSave = () =>
      browser.eval("() => native.saveReadSlot(0).then(({ data }) => data)");
    const solo = await soloSave();
    const joinByAddress = async (value) => {
      await browser.go(`${site.origin}/?skipTitle=1&showMenu=1`);
      await browser.waitFor(
        "() => !!document.getElementById('mp-join-btn')",
        "the menu",
      );
      // The panels are nested menus; open the last one, then use the real form.
      await browser.eval(
        `() => document.querySelector('[data-mp-action="join-ip"]').click()`,
      );
      await browser.waitFor(
        "() => document.getElementById('mp-join-btn').getClientRects().length > 0",
        "the join form",
      );
      await browser.type("#mp-join-name", "Tester");
      await browser.type("#mp-join-address", value);
      await browser.click("#mp-join-btn");
    };
    const status = () =>
      browser.eval(
        `() => [...document.querySelectorAll("#mp-join-status, #mp-lobby-status")]
        .map((item) => item.textContent.trim()).join(" ")`,
      );

    await check("bad and refused addresses explain themselves", async () => {
      await joinByAddress("http://example");
      await sleep(200);
      const invalid = await status();
      expect(/ws:\/\//.test(invalid), `said "${invalid}"`);
      const closed = await freePort();
      await joinByAddress(`${tls ? "wss" : "ws"}://localhost:${closed}`);
      return browser.waitFor(
        `() => {
        const text = document.getElementById("mp-join-status").textContent;
        return /could not reach/i.test(text) && text;
      }`,
        "the refusal to be explained",
      );
    });

    await check("an outdated server explains itself", async () => {
      const { WebSocketServer } = await import("ws");
      const stale = new WebSocketServer({ port: 0, host: "127.0.0.1" });
      stale.on("connection", (socket) =>
        socket.send(
          JSON.stringify({
            type: "welcome",
            playerId: "x",
            roomId: "default",
            isHost: true,
            protocolVersion: 1,
          }),
        ),
      );
      await new Promise((resolve) => stale.on("listening", resolve));
      const front = await relay(stale.address().port, tls);
      try {
        await joinByAddress(`${tls ? "wss" : "ws"}://localhost:${front.port}`);
        await sleep(1000);
        const message = await status();
        expect(/Incompatible server/.test(message), `said "${message}"`);
      } finally {
        front.cut();
        front.server.close();
        stale.close();
      }
    });

    if (tls)
      await check("mixed content is explained", async () => {
        await joinByAddress("ws://192.168.1.20");
        await sleep(200);
        const message = await status();
        expect(/secure/i.test(message), `said "${message}"`);
      });

    await check("two players join and see each other", async () => {
      await joinByAddress(address);
      await browser.waitFor(
        "() => /Tester/.test(document.getElementById('mp-lobby-players').textContent)",
        "the lobby",
      );
      partner = new Partner(port);
      await partner.until((p) => p.players?.length === 2, "the lobby");
      await browser.waitFor(
        "() => /Partner/.test(document.getElementById('mp-lobby-players').textContent)",
        "the partner",
      );
      link.cut();
      await browser.waitFor(
        "() => /Disconnected/.test(document.getElementById('mp-lobby-status').textContent)",
        "the lobby to report the drop",
      );
      link.restore();
      await browser.waitFor(
        "() => /connected$/.test(document.getElementById('mp-lobby-status').textContent)" +
          " || /Waiting/.test(document.getElementById('mp-lobby-status').textContent)",
        "the lobby to reconnect",
      );
      // Losing the connection hands the host role to the partner.
      await partner.until((p) => p.players?.length === 2, "the lobby again");
      partner.send({ type: "start_game" });
      await browser.waitFor(
        "() => !!window.darkWarApp?.hasOnlineSnapshot",
        "the shared world",
      );
      await sleep(1000);
      const seen = `(id) => {
      const other = darkWarApp.game.getState().entities.find((e) => e.id === id);
      return other && [other.worldX, other.worldY];
    }`;
      const from = await browser.eval(seen, partner.id);
      expect(from, "the partner is not visible");
      let moved = 0;
      for (const [vx, vy] of [
        [160, 0],
        [-160, 0],
        [0, 160],
        [0, -160],
      ]) {
        const before = await browser.eval(seen, partner.id);
        partner.send({ type: "velocity", vx, vy, seq: 1 });
        await sleep(600);
        partner.send({ type: "velocity", vx: 0, vy: 0, seq: 2 });
        const after = await browser.eval(seen, partner.id);
        moved = Math.max(
          moved,
          Math.hypot(after[0] - before[0], after[1] - before[1]),
        );
      }
      expect(moved > 16, `partner moved ${moved.toFixed(0)}px`);
      await browser.screenshot("two-players");
      return `partner moved ${moved.toFixed(0)}px`;
    });

    await check("own input reaches the server", async () => {
      const before = await player();
      let best = 0;
      for (const key of ["d", "a", "s", "w"]) {
        const from = await player();
        await browser.hold([key], 500);
        await sleep(400);
        const to = await player();
        best = Math.max(best, Math.hypot(to.x - from.x, to.y - from.y));
      }
      expect(best > 16, `moved ${best.toFixed(0)}px`);
      const ack = await browser.eval(
        "() => darkWarApp.multiplayerClient.getLastAckedSeq()",
      );
      expect(ack > 0, "no input was acknowledged");
      return `player ${before.id.slice(0, 8)}, ${ack} inputs acknowledged`;
    });

    await check(
      "a dropped connection recovers as the same player",
      async () => {
        const before = await player();
        link.cut();
        await browser.waitFor("() => !darkWarApp.onlineConnected", "the drop");
        const message = await alerts();
        await sleep(1500);
        link.restore();
        await browser.waitFor(
          "() => darkWarApp.onlineConnected && darkWarApp.hasOnlineSnapshot",
          "the reconnect",
          20000,
        );
        const after = await player();
        expect(after.id === before.id, "came back as a different player");
        const drift = Math.hypot(after.x - before.x, after.y - before.y);
        expect(drift < 128, `came back ${drift.toFixed(0)}px away`);
        return message.slice(-80);
      },
    );

    await check("solo saves survive multiplayer", async () => {
      expect(solo && (await soloSave()) === solo, "the solo save changed");
    });
  } finally {
    partner?.socket.close();
    link.cut();
    link.server.close();
    rmSync(saves, { recursive: true, force: true });
  }
}

const quantile = (values, q) =>
  [...values].sort((a, b) => a - b)[
    Math.min(values.length - 1, Math.floor(values.length * q))
  ];

/** Collect and clear the frames recorded since the last call. */
async function sample() {
  const raw = await browser.eval(`() => {
    const p = __probe, value = { frames: p.frames, work: p.work,
      heap: performance.memory?.usedJSHeapSize,
      nodes: document.getElementsByTagName("*").length,
      entities: darkWarApp.game.getState().entities.length,
      depth: darkWarApp.game.getState().depth };
    p.frames = []; p.work = [];
    return value;
  }`);
  const mean = raw.frames.reduce((a, b) => a + b, 0) / raw.frames.length;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    frames: raw.frames.length,
    fps: round(1000 / mean),
    frameP95: round(quantile(raw.frames, 0.95)),
    workP50: round(quantile(raw.work, 0.5)),
    workP95: round(quantile(raw.work, 0.95)),
    workP99: round(quantile(raw.work, 0.99)),
    workMax: round(Math.max(...raw.work)),
    heapMB: raw.heap && round(raw.heap / 1048576),
    nodes: raw.nodes,
    entities: raw.entities,
    depth: raw.depth,
  };
}

async function measureStartup(site) {
  site.transferred.clear();
  await browser.go(`${site.origin}/?fresh=${Date.now()}`);
  await browser.waitFor(
    "() => document.querySelector('.title-image')?.complete",
    "the title image",
  );
  await sleep(3000);
  const timing = await browser.eval(`() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    return { domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
      loadMs: Math.round(nav.loadEventEnd),
      firstPaintMs: paint && Math.round(paint.startTime) };
  }`);
  const entries = [...site.transferred];
  const total = (test) =>
    Math.round(
      entries.filter(([path]) => test(path)).reduce((n, [, b]) => n + b, 0) /
        1024,
    );
  return {
    ...timing,
    requests: entries.length,
    totalKB: total(() => true),
    scriptKB: total((path) => path.endsWith(".js")),
    imageKB: total((path) => /\.(png|webp|svg)$/.test(path)),
    soundKB: total((path) => path.endsWith(".ogg")),
  };
}

async function soak(site, minutes) {
  await startSolo(site.origin);
  await browser.eval("() => { __probe.recording = true; }");
  const samples = [];
  const end = Date.now() + minutes * 60000;
  const [w, h] = await browser.eval("() => [innerWidth, innerHeight]");
  let step = 0;
  let nextSample = Date.now() + 60000;
  while (Date.now() < end) {
    const keys = [["d"], ["s"], ["a"], ["w"], ["d", "s"], ["a", "w"]][step % 6];
    await browser.hold(keys, 1500);
    const angle = step * 1.3;
    await browser.pointer(
      w / 2 + Math.cos(angle) * 200,
      h / 2 + Math.sin(angle) * 200,
      0,
    );
    step++;
    if (Date.now() < nextSample) continue;
    nextSample += 60000;
    const entry = { minute: samples.length + 1, ...(await sample()) };
    samples.push(entry);
    console.log(`  ${JSON.stringify(entry)}`);
    // Tour the world, outside and down, and keep the tester alive.
    await browser.eval(
      `(index) => {
        const game = darkWarApp.game;
        if (index % 3 === 0) {
          game.reset([0, 1, 4, 6][(index / 3) % 4]);
          darkWarApp.reinitializePhysicsForCurrentState();
        }
        const p = game.getState().player;
        p.hp = p.hpMax;
      }`,
      samples.length,
    );
  }
  await browser.screenshot("soak-end");
  return samples;
}

async function main() {
  if (!existsSync(join(DIST, "index.html")))
    throw new Error("Run npm run build:web first.");
  if (!existsSync(join(ROOT, "app", "server-bundle.js")))
    throw new Error("Run npm run build:server first.");
  mkdirSync(outDir, { recursive: true });
  const tls = args.secure && {
    cert: readFileSync(args.cert),
    key: readFileSync(args.key),
  };
  const site = await serveSite(tls);
  const report = { browser: browserName };
  try {
    browser = await Browser.open();
    report.version = browser.version;
    console.log(`${browserName} ${browser.version} on ${browser.platform}`);
    report.viewport = await browser.resize(viewWidth, viewHeight);
    report.startup = await measureStartup(site);
    console.log(`  startup ${JSON.stringify(report.startup)}`);
    if (args.soak) {
      report.soak = await soak(site, Number(args.soak));
    } else {
      await soloChecks(site);
      await multiplayerChecks(site, tls);
    }
    await browser.collectErrors();
    report.pageErrors = browser.errors;
    if (report.pageErrors.length)
      console.log(`  page errors: ${report.pageErrors.join(" | ")}`);
  } finally {
    report.checks = results;
    writeFileSync(
      join(outDir, "report.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    await browser?.close();
    site.server.close();
    site.server.closeAllConnections();
    for (const child of children) child.kill();
  }
  console.log(`Report: ${join(outDir, "report.json")}`);
  const failed = results.filter((result) => !result.ok).length;
  if (failed || report.pageErrors.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  for (const child of children) child.kill();
  process.exitCode = 1;
});
