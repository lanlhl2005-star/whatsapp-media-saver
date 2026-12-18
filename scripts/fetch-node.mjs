/**
 * Download a standalone Windows x64 node.exe (Node 20 LTS) into vendor/,
 * so the packaged Electron app can run the daemon as a child process
 * without requiring colleagues to install Node.
 *
 * The download is verified against the official SHASUMS256.txt published
 * alongside the release on nodejs.org. Bump NODE_VERSION deliberately;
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
const fileName = `node-v${NODE_VERSION}-win-x64.zip`;

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  fs.mkdirSync(vendorDir, { recursive: true });
  if (fs.existsSync(dest) && !process.argv.includes('--force')) {
    console.log(`vendor/node.exe already exists (use --force to re-download)`);
    return;
  }

  console.log(`Downloading ${base}/${fileName} …`);
  const [zip, shasums] = await Promise.all([
    fetchBuffer(`${base}/${fileName}`),
    fetchBuffer(`${base}/SHASUMS256.txt`).then((b) => b.toString('utf8')),
  ]);

  const expected = shasums
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .find(([, name]) => name === fileName)?.[0];
  if (!expected) throw new Error(`No checksum entry for ${fileName}`);
  const actual = crypto.createHash('sha256').update(zip).digest('hex');
  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${fileName}: ${actual} != ${expected}`);
  }
  console.log('Checksum verified.');

  // Extract just node.exe from the zip. Use the platform unzip if present,
  // otherwise fall back to a minimal stored/deflate zip reader via zlib.
  const tmpZip = path.join(vendorDir, fileName);
  fs.writeFileSync(tmpZip, zip);
  try {
    const { execFileSync } = await import('node:child_process');
    if (process.platform === 'win32') {
      execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `Expand-Archive -Force '${tmpZip}' '${vendorDir}\\extract'`,
        ],
        { stdio: 'inherit' },
      );
    } else {
      execFileSync('unzip', ['-q', '-o', tmpZip, '-d', path.join(vendorDir, 'extract')], {
        stdio: 'inherit',
      });
    }
    const extracted = path.join(
      vendorDir,
      'extract',
      `node-v${NODE_VERSION}-win-x64`,
      'node.exe',
    );
    fs.copyFileSync(extracted, dest);
    fs.rmSync(path.join(vendorDir, 'extract'), { recursive: true, force: true });
  } finally {
    fs.rmSync(tmpZip, { force: true });
  }
  console.log(`Wrote ${dest} (Node v${NODE_VERSION} win-x64)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
