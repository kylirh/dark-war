/** Guard shipped assets and the paths that load them against drifting apart. */
import { readFileSync, readdirSync } from "node:fs";
import { join, posix, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { MUSIC_FILES, SOUND_FILES } from "./client/systems/audio/shipped-audio";

const ROOT = resolve(__dirname, "..");
const APP = join(ROOT, "app");

/** Build output for tools and tests; the game never loads it. */
const NOT_LOADED_AT_RUNTIME = ["assets/data/visual-manifest.json"];

/** The one computed path. `shipped-audio.ts` lists every value it can take. */
const AUDIO_TEMPLATE = "assets/${path}.ogg";

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith("."))
    .flatMap((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? filesUnder(path) : [path];
    });
}

/**
 * Asset paths named in source text. A path containing `${...}` is returned as
 * written, so it matches no file and is reported: list the files instead.
 */
function pathsInSource(source: string): string[] {
  const paths = source.matchAll(/assets\/(?:[\w./-]|\$\{[^}]*\})+\.\w+/g);
  return [...paths].map((match) => match[0]);
}

/** Local `url(...)` targets in a stylesheet, without any query or fragment. */
function urlsInStylesheet(css: string): string[] {
  return [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
    .map((match) => match[1].trim())
    .filter((url) => !/^(?:data|https?):/.test(url))
    .map((url) => url.replace(/[?#].*$/, ""));
}

function fromStylesheet(stylesheet: string, url: string): string {
  return posix.join(posix.dirname(stylesheet), url);
}

/** References with no file, and files with no reference. */
function drift(
  references: readonly string[],
  files: readonly string[],
): { missing: string[]; orphaned: string[] } {
  return {
    missing: [...new Set(references)].filter((path) => !files.includes(path)),
    orphaned: files.filter((path) => !references.includes(path)),
  };
}

describe("asset references", () => {
  it("ships exactly the files the game loads", () => {
    const files = filesUnder(join(APP, "assets")).map((path) =>
      relative(APP, path).split(sep).join("/"),
    );
    const sources = [
      ...filesUnder(join(ROOT, "src")),
      ...filesUnder(join(ROOT, "electron")),
      join(APP, "index.html"),
    ]
      .filter((path) => /\.(?:ts|js|html)$/.test(path))
      .filter((path) => !path.endsWith(".test.ts"))
      .map((path) => readFileSync(path, "utf8"));
    const references = [
      ...sources
        .flatMap(pathsInSource)
        .filter((path) => path !== AUDIO_TEMPLATE),
      ...SOUND_FILES.map((id) => `assets/sounds/${id}.ogg`),
      ...MUSIC_FILES.map((id) => `assets/music/${id}.ogg`),
      // Scripts pass `url("../...")` in custom properties that styles.css uses.
      ...sources
        .flatMap(urlsInStylesheet)
        .filter((url) => url.startsWith("../"))
        .map((url) => fromStylesheet("assets/css/styles.css", url)),
      ...files
        .filter((file) => file.endsWith(".css"))
        .flatMap((file) =>
          urlsInStylesheet(readFileSync(join(APP, file), "utf8")).map((url) =>
            fromStylesheet(file, url),
          ),
        ),
      ...NOT_LOADED_AT_RUNTIME,
    ];

    expect(drift(references, files)).toEqual({ missing: [], orphaned: [] });
  });

  it("reports missing files, orphaned files and computed paths", () => {
    const css = `
      a { src: url("../fonts/typo.woff"); mask: url(data:x); }
      b { src: url(sibling.svg#shape); }
    `;
    const references = [
      ...pathsInSource('"assets/img/kept.png" `assets/img/title-${n}.webp`'),
      ...urlsInStylesheet(css).map((url) =>
        fromStylesheet("assets/css/a.css", url),
      ),
    ];

    expect(
      drift(references, [
        "assets/img/kept.png",
        "assets/img/title-1.webp",
        "assets/css/sibling.svg",
      ]),
    ).toEqual({
      missing: ["assets/img/title-${n}.webp", "assets/fonts/typo.woff"],
      orphaned: ["assets/img/title-1.webp"],
    });
  });
});
