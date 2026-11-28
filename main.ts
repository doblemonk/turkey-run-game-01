/* Turkey Trot — Great Thanksgiving Escape.
 * Entrypoint the grader runs (node22): copies the static game files
 * from game/ into $MAKEFUN_OUTPUT_DIR (out/ locally) and writes a
 * deterministic build manifest.
 * No network, no randomness, no timestamps: two runs produce the
 * same files, byte for byte.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, "game");
const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(root, "out");

mkdirSync(outDir, { recursive: true });

const files = readdirSync(srcDir)
  .filter((f) => statSync(join(srcDir, f)).isFile())
  .sort();

const manifest: string[] = [];
for (const f of files) {
  copyFileSync(join(srcDir, f), join(outDir, f));
  const bytes = readFileSync(join(outDir, f));
  const sha = createHash("sha256").update(bytes).digest("hex");
  manifest.push(`${f} ${bytes.length} ${sha}`);
}
writeFileSync(join(outDir, "BUILD.txt"), manifest.join("\n") + "\n");

console.log("Turkey Trot build complete.");
console.log(`Wrote ${files.length} files to out/: ${files.join(", ")}`);
console.log("Open out/index.html in a desktop browser to play.");
console.log("Controls: Space/click jump (twice = double flap), Down dive,");
console.log("Left/Right slow/sprint, P pause, M mute, R restart.");
