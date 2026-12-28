/**
 * Turns raw recordings into the game's Ogg Opus assets.
 *
 *   npx electron tools/audio/encode-audio.cjs <raw-dir> [--only=id,id] [--check]
 *
 * Raw files are named `<id>__<anything>.<ext>`; `manifest.json` says what each
 * id is (effect, loop, ambience, music, sting) and which takes to leave out.
 * There is no ffmpeg dependency: Electron's own Chromium decodes the source and
 * encodes Opus through WebCodecs, and `ogg-opus.cjs` wraps the packets.
 * `--check` decodes the files already in the asset folders and only measures.
 */
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { muxOggOpus } = require("./ogg-opus.cjs");

const ROOT = path.join(__dirname, "../..");
const MANIFEST = JSON.parse(
  fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8"),
);
const PAGE = fs.readFileSync(path.join(__dirname, "encoder-page.js"), "utf8");

const args = process.argv.slice(2).filter((arg) => !arg.endsWith(".cjs"));
const flags = args.filter((arg) => arg.startsWith("--"));
const rawDir = args.find((arg) => !arg.startsWith("--"));
const only = flags
  .find((flag) => flag.startsWith("--only="))
  ?.slice(7)
  .split(",");
const checkOnly = flags.includes("--check");

function outputPath(id, take, takes) {
  const { kind } = MANIFEST[id];
  const folder = kind === "music" || kind === "sting" ? "music" : "sounds";
  const suffix = takes > 1 ? `-${take + 1}` : "";
  return path.join(ROOT, "app/assets", folder, `${id}${suffix}.ogg`);
}

/** Raw takes for one id, in a stable order, without the rejected ones. */
function takesFor(id) {
  const { skip = [], maxTakes = 4 } = MANIFEST[id];
  return fs
    .readdirSync(rawDir)
    .filter((name) => name.startsWith(`${id}__`))
    .filter((name) => !skip.some((token) => name.includes(token)))
    .sort()
    .slice(0, maxTakes);
}

async function inPage(window, call, ...values) {
  const encoded = values.map((value) => JSON.stringify(value)).join(",");
  return window.webContents.executeJavaScript(`${call}(${encoded})`);
}

function row(name, stats) {
  const columns = [
    name.padEnd(24),
    `${stats.seconds.toFixed(2)}s`.padStart(8),
    `peak ${stats.peakDb.toFixed(1)}`.padStart(11),
    `loud ${stats.loudness.toFixed(1)}`.padStart(11),
    `quiet ${(stats.silence * 100).toFixed(0)}%`.padStart(10),
    `onsets ${stats.onsets}`.padStart(10),
  ];
  if (stats.seam !== undefined) columns.push(`seam ${stats.seam.toFixed(3)}`);
  return columns.join(" ");
}

async function encodeAll(window) {
  let total = 0;
  for (const id of Object.keys(MANIFEST)) {
    if (only && !only.includes(id)) continue;
    const takes = takesFor(id);
    if (takes.length === 0) {
      console.log(`${id}: no raw takes, skipped`);
      continue;
    }
    for (const [index, name] of takes.entries()) {
      const source = fs.readFileSync(path.join(rawDir, name));
      const result = await inPage(
        window,
        "encodeTake",
        source.toString("base64"),
        MANIFEST[id],
      );
      const ogg = muxOggOpus({
        head: Buffer.from(result.head, "base64"),
        packets: result.packets.map((packet) => Buffer.from(packet, "base64")),
        sampleCount: result.sampleCount,
      });
      const target = outputPath(id, index, takes.length);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, ogg);
      total += ogg.length;
      const stats = await inPage(
        window,
        "measure",
        ogg.toString("base64"),
        MANIFEST[id].kind,
      );
      console.log(row(path.basename(target), stats), name.split("__")[1]);
    }
  }
  console.log(`${(total / 1e6).toFixed(1)} MB written`);
}

async function checkAll(window) {
  for (const folder of ["sounds", "music"]) {
    const directory = path.join(ROOT, "app/assets", folder);
    if (!fs.existsSync(directory)) continue;
    for (const name of fs.readdirSync(directory).sort()) {
      if (!name.endsWith(".ogg")) continue;
      // "day-1" is a track; "car-crash-1" is a take of "car-crash".
      const stem = path.basename(name, ".ogg");
      const id = MANIFEST[stem] ? stem : stem.replace(/-\d+$/, "");
      if (only && !only.includes(id)) continue;
      const data = fs.readFileSync(path.join(directory, name));
      const kind = MANIFEST[id]?.kind ?? "effect";
      const stats = await inPage(
        window,
        "measure",
        data.toString("base64"),
        kind,
      );
      console.log(row(name, stats));
    }
  }
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { backgroundThrottling: false, sandbox: true },
  });
  let exitCode = 0;
  try {
    // A file page is a secure context, which WebCodecs requires.
    await window.loadFile(path.join(__dirname, "encoder.html"));
    await window.webContents.executeJavaScript(`${PAGE}\n;0`);
    if (checkOnly) await checkAll(window);
    else if (rawDir) await encodeAll(window);
    else throw new Error("Usage: encode-audio.cjs <raw-dir> | --check");
  } catch (error) {
    console.error(error);
    exitCode = 1;
  }
  app.exit(exitCode);
});
