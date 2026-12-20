// SULFUR POST — Caldera Mail Run
// Entrypoint: salin game/ + screenshots/ ke direktori output, lalu tulis dossier.json.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || "/output");

function copyTree(name: string): void {
  const src = join(here, name);
  if (!existsSync(src)) throw new Error(`folder sumber tidak ditemukan: ${name}`);
  cpSync(src, join(outputDir, name), { recursive: true, force: true });
}

function validateScreenshots(): string[] {
  const dir = join(here, "screenshots");
  const shots = readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`jumlah screenshot harus 3-4, ditemukan ${shots.length}: ${shots.join(", ")}`);
  }
  for (const f of shots) {
    const bytes = statSync(join(dir, f)).size;
    if (bytes > 256 * 1024) throw new Error(`screenshot ${f} terlalu besar: ${bytes} byte (maks 256 KiB)`);
  }
  return shots;
}

function countFiles(dir: string): { files: number; bytes: number } {
  let files = 0, bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countFiles(p);
      files += sub.files; bytes += sub.bytes;
    } else {
      files++; bytes += statSync(p).size;
    }
  }
  return { files, bytes };
}

function main(): void {
  const shots = validateScreenshots();
  mkdirSync(outputDir, { recursive: true });
  copyTree("game");
  copyTree("screenshots");

  const dossier = buildDossier(outputDir, {
    text_max_bytes: 1536 * 1024,
    screenshot_max_count: 4,
    screenshot_max_bytes: 256 * 1024,
    game_max_files: 64,
    game_max_bytes: 4 * 1024 * 1024,
  });
  writeFileSync(join(outputDir, "dossier.json"), dossier, "utf8");
  const game = countFiles(join(outputDir, "game"));
  console.log("SULFUR POST — Caldera Mail Run");
  console.log(`  output      : ${outputDir}`);
  console.log(`  game/       : ${game.files} file, ${game.bytes} byte`);
  console.log(`  screenshots : ${shots.length} (${shots.join(", ")})`);
  console.log(`  dossier.json: ${dossier.length} karakter`);
}

main();
