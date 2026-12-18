import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadWithRetry, isTransientDownloadError } from '../src/session.js';

test('transient errors are recognised', () => {
  assert.equal(isTransientDownloadError(new Error('terminated')), true);
  assert.equal(isTransientDownloadError(new Error('read ECONNRESET')), true);
  assert.equal(isTransientDownloadError(new Error('plain media download failed: HTTP 503')), true);
  assert.equal(isTransientDownloadError(new Error('Cannot derive from empty media key')), false);
});

test('retries transient failure then succeeds', async () => {
  let calls = 0;
  const result = await downloadWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) throw new Error('terminated');
      return 'ok';
    },
    { sleep: async () => {} },
  );
  assert.equal(result, 'ok');
  assert.equal(calls, 3);
});

test('does not retry permanent failure', async () => {
  let calls = 0;
  await assert.rejects(
    downloadWithRetry(
      async () => {
        calls += 1;
        throw new Error('Cannot derive from empty media key');
      },
      { sleep: async () => {} },
    ),
    /empty media key/,
  );
  assert.equal(calls, 1);
});

test('gives up after max attempts', async () => {
  let calls = 0;
  await assert.rejects(
    downloadWithRetry(
      async () => {
        calls += 1;
        throw new Error('terminated');
      },
      { sleep: async () => {} },
    ),
    /terminated/,
  );
  assert.equal(calls, 3);
});
