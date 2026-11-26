/**
 * Marks each build output with its module system.
 *
 * The package itself has no "type" field, so Node treats .js as CommonJS. The
 * ESM output needs "type": "module" to be loaded as ES modules, and the CJS
 * output is marked explicitly so it stays CommonJS regardless of what the
 * root package.json ever says.
 */
import { mkdir, writeFile } from "node:fs/promises";

const targets = [
    ["dist/cjs", "commonjs"],
    ["dist/esm", "module"],
];

for (const [dir, type] of targets) {
    await mkdir(dir, { recursive: true });
    await writeFile(`${dir}/package.json`, `${JSON.stringify({ type }, null, 2)}\n`);
    console.log(`stamped ${dir}/package.json as ${type}`);
}
