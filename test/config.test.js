import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';

test('old default mediaTypes expands to all media kinds', () => {
  const cfg = loadConfig({ mediaTypes: ['image', 'video', 'document'] });
  assert.deepEqual(cfg.mediaTypes, [
    'image',
    'video',
    'document',
    'audio',
    'ptt',
    'sticker',
  ]);
});

test('an explicit mediaTypes restriction is respected', () => {
  const cfg = loadConfig({ mediaTypes: ['image'] });
  assert.deepEqual(cfg.mediaTypes, ['image']);
});
