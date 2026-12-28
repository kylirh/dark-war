/** Guard shipped assets and the paths that load them against drifting apart. */
import { readFileSync, readdirSync } from "node:fs";
import { join, posix, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { SoundEffect } from "./engine/content/sound-effects";

const ROOT = resolve(__dirname, "..");
const APP = join(ROOT, "app");

/** Build output for tools and tests; the game never loads it. */
const NOT_LOADED_AT_RUNTIME = ["assets/data/visual-manifest.json"];

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith("."))
    .flatMap((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? filesUnder(path) : [path];
    });
}

/** Asset paths named in source text, with each `${...}` turned into `*`. */
function pathsInSource(source: string): string[] {
  const names = source.matchAll(/assets\/(?:[\w./-]|\$\{[^}]*\})+\.\w+/g);
  return [...names].map((match) => match[0].replace(/\$\{[^}]*\}/g, "*"));
}

/** App-relative paths of the files a stylesheet loads with a `../` URL. */
function pathsInStylesheet(stylesheet: string, css: string): string[] {
  return [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
    .map((match) => match[1])
    .filter((url) => url.startsWith("../"))
    .map((url) => posix.join(posix.dirname(stylesheet), url));
}

function names(reference: string, file: string): boolean {
  const [head, tail] = reference.split("*");
  if (tail === undefined) return reference === file;
  return file.startsWith(head) && file.endsWith(tail);
}

/** References with no file, and files with no reference. */
function drift(
  references: readonly string[],
  files: readonly string[],
): { missing: string[]; orphaned: string[] } {
  return {
    missing: [...new Set(references)].filter(
      (reference) => !files.some((file) => names(reference, file)),
    ),
    orphaned: files.filter(
      (file) => !references.some((reference) => names(reference, file)),
    ),
  };
}

describe("asset references", () => {
  it("ships exactly the files the game loads", () => {
    const files = filesUnder(join(APP, "assets")).map((path) =>
      relative(APP, path).split(sep).join("/"),
    );
    const sources = [
      ...filesUnder(join(ROOT, "src")).filter(
        (path) => path.endsWith(".ts") && !path.endsWith(".test.ts"),
      ),
      join(APP, "index.html"),
    ];
    const references = [
      ...sources
        .flatMap((path) => {
          const source = readFileSync(path, "utf8");
          return [
            ...pathsInSource(source),
            // Scripts hand `url(...)` values to rules in the main stylesheet.
            ...pathsInStylesheet("assets/css/styles.css", source),
          ];
        })
        // The sound loader's template would match every file in the directory.
        .filter((reference) => reference !== "assets/sounds/*.ogg"),
      ...Object.values(SoundEffect).map(
        (effect) => `assets/sounds/${effect}.ogg`,
      ),
      ...files
        .filter((file) => file.endsWith(".css"))
        .flatMap((file) =>
          pathsInStylesheet(file, readFileSync(join(APP, file), "utf8")),
        ),
      ...NOT_LOADED_AT_RUNTIME,
    ];

    expect(drift(references, files)).toEqual({ missing: [], orphaned: [] });
  });

  it("reports both a missing file and an orphaned one", () => {
    const references = [
      ...pathsInSource("<img src=`assets/img/title-${num}.webp` />"),
      ...pathsInStylesheet(
        "assets/css/a.css",
        'a { src: url("../fonts/typo.woff"); mask: url(data:x); }',
      ),
    ];

    expect(
      drift(references, ["assets/img/title-1.webp", "assets/img/old.png"]),
    ).toEqual({
      missing: ["assets/fonts/typo.woff"],
      orphaned: ["assets/img/old.png"],
    });
  });
});
