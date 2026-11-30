// Skyfall Isles — the entry program (Node 22+, standard library only).
//
//   node main.ts                 validate game/ and hand the entry in: copy game/ and screenshots/
//                                to $MAKEFUN_OUTPUT_DIR (default /output) and write dossier.json
//   node main.ts --serve         serve game/ on http://127.0.0.1:8080 to play it
//   node main.ts --serve --port 9000
//
// The game itself is game/: static files, three.js vendored under game/vendor/, no network request
// and no build step, so a browser can open it offline. Validation reads only what is on disk: the
// file/size caps the scorer applies, the module graph the page imports, and that every import
// resolves inside game/.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, lstatSync } from 'node:fs';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_IMAGES, DOSSIER_MAX_BYTES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';


const here = fileURLToPath(new URL('.', import.meta.url));
const GAME = join(here, 'game');

/** The scorer's caps, copied from the kit: a refusal here is a refusal there. */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

const args = process.argv.slice(2);
const serve = args.includes('--serve');
const portIndex = args.indexOf('--port');
const portArg = portIndex === -1 ? 8080 : Number(args[portIndex + 1]);
const port = Number.isInteger(portArg) && portArg > 0 && portArg < 65536 ? portArg : 8080;

// ---- validation ----

/** Every file under game/, as a slash-separated path relative to game/. */
function listFiles(dir, prefix = '') {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    const full = join(dir, entry.name);
    if (lstatSync(full).isSymbolicLink()) {
      found.push({ rel, bytes: 0, link: true });
    } else if (entry.isDirectory()) {
      found.push({ rel, bytes: 0, dir: true }, ...listFiles(full, rel));
    } else {
      found.push({ rel, bytes: statSync(full).size });
    }
  }
  return found;
}

/** The relative specifiers a source file pulls in: ES imports/re-exports and page-level script/link refs. */
function importsOf(rel, text) {
  const refs = [];
  if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
    for (const m of text.matchAll(/(?:^|[\s;{(])(?:import|export)\s[^'"]*?from\s*["\']([^"\']+)["\']/g)) refs.push(m[1]);
    for (const m of text.matchAll(/\bimport\s*\(\s*["\']([^"\']+)["\']\s*\)/g)) refs.push(m[1]);
    for (const m of text.matchAll(/^\s*import\s*["\']([^"\']+)["\']/gm)) refs.push(m[1]);
  }
  if (rel.endsWith('.html')) {
    for (const m of text.matchAll(/<script[^>]*\ssrc=["\']([^"\']+)["\']/g)) refs.push(m[1]);
    for (const m of text.matchAll(/<link[^>]*\shref=["\']([^"\']+)["\']/g)) refs.push(m[1]);
  }
  return refs;
}

/** Refuse what the scorer would refuse, and report a module graph that does not close over game/. */
function validate() {
  const problems = [];
  const n = (v) => v.toLocaleString('en-US');
  if (!existsSync(GAME)) return [`game/ is missing (it holds the static game, index.html at its root)`];

  const entries = listFiles(GAME);
  const files = entries.filter((e) => !e.dir);
  const dirs = entries.filter((e) => e.dir);
  const indexPath = join(GAME, 'index.html');
  if (!existsSync(indexPath)) problems.push('game/index.html is missing');
  else if (statSync(indexPath).size > INDEX_HTML_MAX_BYTES) problems.push(`game/index.html is ${n(statSync(indexPath).size)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  if (!existsSync(join(GAME, 'vendor', 'three.module.js'))) problems.push('game/vendor/three.module.js is missing (three.js is vendored, never loaded from a CDN)');

  const fileEntries = entries.length;
  if (fileEntries > caps.game_max_files) problems.push(`game/ has ${n(fileEntries)} files and directories (max ${n(caps.game_max_files)})`);
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  if (total > caps.game_max_bytes) problems.push(`game/ files come to ${n(total)} bytes (max ${n(caps.game_max_bytes)})`);
  for (const e of entries) {
    if (Buffer.byteLength(e.rel) > caps.game_path_max_bytes) problems.push(`game/${e.rel} is a path over ${n(caps.game_path_max_bytes)} bytes`);
    if (e.link) problems.push(`game/${e.rel} is a symbolic link (game/ holds plain files and directories only)`);
  }
  for (const f of files) {
    if (!/\.(html|js|mjs|css|json|txt|png|jpg|jpeg|webp|svg|glb|gltf|bin|wasm|woff2)$/i.test(f.rel)) problems.push(`game/${f.rel} is a file type the scorer does not read`);
  }

  const byPath = new Set(entries.filter((e) => !e.dir).map((e) => e.rel));
  let scanned = 0;
  const graph = new Set();
  const queue = ['index.html'];
  while (queue.length > 0) {
    const rel = queue.pop();
    if (graph.has(rel)) continue;
    graph.add(rel);
    if (!byPath.has(rel)) {
      problems.push(`game/${rel} is imported but missing`);
      continue;
    }
    if (!/\.(html|js|mjs)$/i.test(rel)) continue;
    scanned += 1;
    const text = readFileSync(join(GAME, rel), 'utf8');
    for (const raw of importsOf(rel, text)) {
      if (/^(?:[a-z]+:)?\/\//i.test(raw) || raw.startsWith('data:')) {
        problems.push(`game/${rel} loads ${raw} over the network (the game must run offline)`);
        continue;
      }
      const bare = raw.split(/[?#]/)[0];
      const target = bare.startsWith('/') ? bare.slice(1) : posix.normalize(posix.join(posix.dirname(rel), bare));
      queue.push(target);
    }
  }

  const sources = files.filter((f) => /\.(html|js|mjs|css)$/i.test(f.rel));
  console.log(`game/: ${n(files.length)} files, ${n(total)} bytes, ${n(sources.length)} source files`);
  console.log(`module graph: ${n(graph.size)} files reachable from index.html (${n(scanned)} scanned)`);
  if (files.some((f) => f.rel.startsWith('vendor/three.module.js'))) console.log('three.js: vendored at game/vendor/three.module.js');
  return problems;
}

// ---- the hand-in ----

function handIn() {
  const problems = validate();
  if (problems.length > 0) {
    console.error(`main.ts: ${problems.length} problem${problems.length === 1 ? '' : 's'} with game/:`);
    for (const line of problems) console.error(`  ${line}`);
    process.exitCode = 1;
    return;
  }

  const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(out, { recursive: true });
  cpSync(GAME, join(out, 'game'), { recursive: true });
  const shots = join(here, 'screenshots');
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(shots)) cpSync(shots, join(out, 'screenshots'), { recursive: true });

  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log(`dossier.json written to ${join(out, 'dossier.json')}`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    const shotCount = existsSync(shots) ? readdirSync(shots).filter((name) => !name.startsWith('.')).length : 0;
    console.error(`  screenshots/: ${shotCount} image${shotCount === 1 ? '' : 's'} (the dossier needs 1 to ${Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES)}, each PNG or JPEG under ${Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES).toLocaleString('en-US')} bytes)`);
    process.exitCode = 1;
  }
}

// ---- playing it locally ----

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function startServer() {
  const root = resolve(GAME);
  createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      response.writeHead(400).end('bad request');
      return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(join(root, posix.normalize(pathname)));
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end('forbidden');
      return;
    }
    let size;
    try {
      if (!statSync(file).isFile()) throw new Error('not a file');
      size = statSync(file).size;
    } catch {
      response.writeHead(404).end('not found');
      return;
    }
    response.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': size,
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  }).listen(port, '127.0.0.1', () => {
    console.log(`Skyfall Isles is on http://127.0.0.1:${port}`);
  });
}

if (serve) {
  const problems = validate();
  if (problems.length > 0) for (const line of problems) console.warn(`  warn: ${line}`);
  startServer();
} else {
  handIn();
}
