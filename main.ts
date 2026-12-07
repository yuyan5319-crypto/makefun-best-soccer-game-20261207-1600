// VOLTA STRIKERS — hand-in program (Node 22, standard library only).
//
// The game is plain static files under game/ (game/index.html plus its ES
// modules, no library and no network request) and the screenshots under
// screenshots/. This program copies both into /output and writes
// /output/dossier.json with the kit's vendored buildDossier library, the
// summary the judge reads.
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Sanity check before copying: the game entry point must exist and be
// non-empty, otherwise the hand-in would ship a broken game.
const entryPoint = join(here, 'game', 'index.html');
if (!existsSync(entryPoint) || statSync(entryPoint).size === 0) {
  throw new Error(`main.ts: game/index.html is missing or empty at ${entryPoint}`);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps, as the kit's RULES.txt states them: the dossier text
// is capped at 160 KiB, at most 4 screenshots of 256 KiB each, game/ holds at
// most 993 files and 48 MiB in all, and no path under game/ exceeds 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  // buildDossier returns the dossier as bytes (a Uint8Array). Write those
  // bytes out untouched — the gate compares dossier.json byte for byte with
  // what the library writes — and decode a copy only for the summary below.
  const bytes = buildDossier(out, caps);
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, bytes);
  // Verify the hand-in actually landed before reporting success.
  if (!existsSync(dossierPath) || statSync(dossierPath).size === 0) {
    throw new Error(`main.ts: dossier.json is missing or empty at ${dossierPath}`);
  }
  console.log(`output: ${out}`);
  const text = new TextDecoder('utf-8').decode(bytes);
  // The dossier shape the library writes: { cover, images, schema, text }
  // under schema "makefun/dossier/v1".
  const parsed = JSON.parse(text) as { cover?: number; images?: unknown[]; text?: string; schema?: string };
  const gameBlock = (parsed.text ?? '').match(/Source files: (\d+) \((\d+) bytes\)/);
  console.log(
    `dossier written: ${bytes.length} bytes, schema ${parsed.schema ?? 'unknown'}, ` +
    `${parsed.images?.length ?? 0} screenshots (cover ${parsed.cover ?? 0}), ` +
    `${gameBlock ? `${gameBlock[1]} source files (${gameBlock[2]} bytes)` : 'source list unread'}`,
  );
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
