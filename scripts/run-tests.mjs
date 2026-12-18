// Cross-platform test runner: Windows cmd.exe does not expand globs, and
// Node 20's test runner does not expand them either, so collect the test
// files ourselves and hand them to `node --test`.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testDir = path.join(root, 'test');
const files = readdirSync(testDir, { recursive: true })
  .filter((f) => String(f).endsWith('.test.js'))
  .map((f) => path.join(testDir, String(f)))
  .sort();

if (files.length === 0) {
  console.error('No *.test.js files found under test/');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  cwd: root,
});
process.exit(result.status ?? 1);
