/**
 * Download a standalone Windows x64 node.exe (Node 20 LTS) into vendor/,
 * so the packaged Electron app can run the daemon as a child process
 * without requiring colleagues to install Node.
 *
 * Downloads the bare win-x64/node.exe from nodejs.org (no zip extraction —
 * Expand-Archive -Force is broken on some PowerShell versions) and verifies
 * it against the official SHASUMS256.txt. Bump NODE_VERSION deliberately;
 * better-sqlite3's prebuilt binary must match this Node major version
 * (CI installs dependencies with the same major).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const NODE_VERSION = process.env.WMS_NODE_VERSION || '20.19.5';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorDir = path.join(root, 'vendor');
const dest = path.join(vendorDir, 'node.exe');
const base = `https://nodejs.org/dist/v${NODE_VERSION}`;
const entryName = 'win-x64/node.exe';

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  fs.mkdirSync(vendorDir, { recursive: true });
  if (fs.existsSync(dest) && !process.argv.includes('--force')) {
    console.log('vendor/node.exe already exists (use --force to re-download)');
    return;
  }

  console.log(`Downloading ${base}/${entryName} …`);
  const [exe, shasums] = await Promise.all([
    fetchBuffer(`${base}/${entryName}`),
    fetchBuffer(`${base}/SHASUMS256.txt`).then((b) => b.toString('utf8')),
  ]);

  const expected = shasums
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .find(([, name]) => name === entryName)?.[0];
  if (!expected) throw new Error(`No checksum entry for ${entryName}`);
  const actual = crypto.createHash('sha256').update(exe).digest('hex');
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${entryName}: ${actual} != ${expected}`);
  }
  console.log('Checksum verified.');

  fs.writeFileSync(dest, exe);
  console.log(`Wrote ${dest} (Node v${NODE_VERSION} win-x64, ${exe.length} bytes)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
