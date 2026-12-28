import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A vendor folder must not depend on another vendor, on the registry or on the router. That is
// what lets one vendor be removed without touching the others.

const VENDORS_DIR = join(process.cwd(), "src", "vendors");
const SHARED_IMPORTS = new Set(["../types.js", "../../connector.js"]);

const vendorFolders = readdirSync(VENDORS_DIR).filter((name) => statSync(join(VENDORS_DIR, name)).isDirectory());

function sourceFiles(folder: string): string[] {
  return readdirSync(join(VENDORS_DIR, folder))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => join(VENDORS_DIR, folder, name));
}

describe("vendor isolation", () => {
  it("every vendor folder is registered, and every registered vendor has a folder", () => {
    const registry = readFileSync(join(VENDORS_DIR, "registry.ts"), "utf8");
    for (const folder of vendorFolders) {
      expect(registry, `vendor ${folder} is not in registry.ts`).toContain(`./${folder}/module.js`);
    }
    const registered = [...registry.matchAll(/\.\/([a-z]+)\/module\.js/g)].map((match) => match[1]);
    expect(registered.sort()).toEqual([...vendorFolders].sort());
  });

  it("no vendor imports another vendor, the registry or the router", () => {
    for (const folder of vendorFolders) {
      for (const file of sourceFiles(folder)) {
        const source = readFileSync(file, "utf8");
        for (const match of source.matchAll(/from "(\.\.?\/[^"]+)"/g)) {
          const specifier = match[1] ?? "";
          if (specifier.startsWith("./")) continue;
          const allowed = SHARED_IMPORTS.has(specifier);
          expect(allowed, `${file} imports ${specifier}`).toBe(true);
        }
      }
    }
  });
});
