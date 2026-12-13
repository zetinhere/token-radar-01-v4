// Launch-Window Radar — token-radar-01 variant 4 (Node, stdlib only).
// Reads /input/snapshot.json, writes /output/board.json + data.js, copies
// dashboard/ and screenshots/, writes dossier.json via the vendored library.
// Locally: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}
const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`launch-window radar: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`launch-window radar: board refused: ${issue}\n`);
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const write = (name: string, data: string | Uint8Array) => {
  writeFileSync(join(out, name), data); chmodSync(join(out, name), 0o644);
};
write('board.json', `${JSON.stringify({ rows: board })}\n`);
write('data.js', dataScript(radar));

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true }); chmodSync(to, 0o755);
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name)); chmodSync(join(to, name), 0o644);
    copied.push(name);
  }
  return copied;
}
copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`launch-window radar: screenshots/ holds ${shots.length}, need 3\n`);
  process.exit(1);
}
write('dossier.json', buildDossier(out, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
}));
process.stdout.write(
  `launch-window radar: ${snapshot.protocols.length} protocols, watchlist ${snapshot.watchlist.length}, ` +
  `${board.length} eligible rows, ${radar.live_size} live-token set aside\n` +
  `windows: ${radar.windows.map((w) => `${w.id}=${w.count}`).join(' ')}\n`);
