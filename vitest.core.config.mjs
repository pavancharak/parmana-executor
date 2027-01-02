// Runs the end-to-end suite against parmana-core's own built packages, not the
// published copies in node_modules. The suite is about what core sends and what
// this service accepts, so both sides must be the code on core's checkout.
//
// Set PARMANA_CORE_DIR to a parmana-core checkout that has been built
// (npm run build:packages there). Example:
//   PARMANA_CORE_DIR=/path/to/parmana-core npx vitest run --config vitest.core.config.mjs
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const core = process.env.PARMANA_CORE_DIR;
if (!core) {
  throw new Error("PARMANA_CORE_DIR must point at a built parmana-core checkout.");
}
const coreRoot = resolve(core);

const packages = ["crypto", "shared", "envelope-verifier", "execution-system"];
for (const p of packages) {
  const entry = resolve(coreRoot, "packages", p, "dist", "index.js");
  if (!existsSync(entry)) {
    throw new Error(`Not built: ${entry}. Run npm run build:packages in ${coreRoot}.`);
  }
}

export default defineConfig({
  resolve: {
    alias: packages.map((p) => ({
      find: new RegExp(`^@parmana/${p}$`),
      replacement: resolve(coreRoot, "packages", p, "dist", "index.js"),
    })),
  },
  test: {
    include: ["tests/e2e-parmana-core.test.ts"],
  },
});
