/**
 * Stage the daemon into build/stage/daemon for packaging as extraResources
 * (nested one level: electron-builder hard-excludes a root node_modules
 * in its copy filter, but allows daemon/node_modules):
 *   build/stage/daemon/src/          daemon source
 *   build/stage/daemon/config.json   defaults (env vars override per-user paths)
 *   build/stage/daemon/package.json  { "type": "module" } etc.
 *   build/stage/daemon/node_modules/ production dependencies only
 *
 * The Electron main process spawns vendor/node.exe on
 * resources/daemon/src/index.js, so these files must be real files on
 * disk (extraResources), not inside the asar archive.
 *
 * Run after `npm ci` (with the same Node major as vendor/node.exe so
 * better-sqlite3's native binary matches).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'build', 'stage', 'daemon');

function copyDir(src, dest) {
  fs.cpSync(src, dest, { recursive: true });
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

copyDir(path.join(root, 'src'), path.join(out, 'src'));
fs.copyFileSync(path.join(root, 'config.json'), path.join(out, 'config.json'));
fs.copyFileSync(path.join(root, 'package.json'), path.join(out, 'package.json'));

// Production dependency directories only (excludes electron etc.).
// Invoke npm via Node + npm_execpath: Node refuses to spawn npm.cmd
// directly on Windows (EINVAL since the CVE-2024-27980 fix).
const npmArgs = ['ls', '--omit=dev', '--all', '--parseable'];
const listing = process.env.npm_execpath
  ? execFileSync(process.execPath, [process.env.npm_execpath, ...npmArgs], {
      cwd: root,
      encoding: 'utf8',
    })
  : execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', npmArgs, {
      cwd: root,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
const prodDirs = listing
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && l !== root && l.includes(`${path.sep}node_modules${path.sep}`));

let copied = 0;
for (const dir of prodDirs) {
  const rel = path.relative(root, dir); // node_modules/<pkg> or nested
  if (rel.startsWith('..')) continue;
  const dest = path.join(out, rel);
  if (fs.existsSync(dest)) continue;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  copyDir(dir, dest);
  copied += 1;
}

console.log(`Staged daemon to ${out} (${copied} production packages)`);
if (!fs.existsSync(path.join(out, 'node_modules', 'better-sqlite3'))) {
  console.error('WARNING: better-sqlite3 not staged — check npm ls output');
  process.exit(1);
}
if (!fs.existsSync(path.join(root, 'vendor', 'node.exe'))) {
  console.warn('WARNING: vendor/node.exe missing — run npm run fetch-node');
}
