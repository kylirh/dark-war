/** Guard npm run examples in the root README against stale script names. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function missingScripts(
  readme: string,
  scripts: Record<string, string>,
): string[] {
  const commands = readme.replace(/<!--[\s\S]*?-->|#.*$/gm, "");
  const names = new Set<string>();
  for (const match of commands.matchAll(/\bnpm[ \t]+run[ \t]+([\w:.-]+)/g)) {
    names.add(match[1]);
  }
  const available = new Set(Object.keys(scripts));
  return [...names].filter((name: string): boolean => !available.has(name));
}

describe("README npm scripts", () => {
  it("documents only scripts defined in package.json", () => {
    const readme = readFileSync("README.md", "utf8");
    const { scripts }: { scripts: Record<string, string> } = JSON.parse(
      readFileSync("package.json", "utf8"),
    );

    expect(missingScripts(readme, scripts)).toEqual([]);
  });

  it("reports the missing name and ignores arguments and comments", () => {
    const fixture = [
      "npm run dev:web -- --open # npm run ignored",
      "<!-- npm run hidden -->",
      "Try `npm run missing:build -- --watch`.",
    ].join("\n");

    expect(missingScripts(fixture, { "dev:web": "vite" })).toEqual([
      "missing:build",
    ]);
  });
});
