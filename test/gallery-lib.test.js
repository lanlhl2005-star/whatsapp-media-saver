import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const lib = require('../app/gallery-lib.cjs');

const items = [
  { fileName: 'a.jpg', kind: 'image', ts: 1000, chatName: 'Site A', sender: 'Chan', caption: 'pump delivery', tags: ['urgent'], lines: [{ text: '14/F' }] },
  { fileName: 'b.mp4', kind: 'video', ts: 2000, chatName: 'Site B', sender: 'Lee', caption: null, tags: [], deleted: true },
  { fileName: 'c.pdf', kind: 'document', ts: 3000, chatName: 'Site A', sender: 'Chan', caption: 'drawing', tags: ['urgent', 'checked'] },
];

test('kindOf by extension and mediaType', () => {
  assert.equal(lib.kindOf('x.JPG'), 'image');
  assert.equal(lib.kindOf('x.mp4'), 'video');
  assert.equal(lib.kindOf('x.ogg'), 'audio');
  assert.equal(lib.kindOf('x.dwg'), 'document');
  assert.equal(lib.kindOf('noext', 'stickerMessage'), 'image');
});

test('normalizeTags trims and dedupes case-insensitively', () => {
  assert.deepEqual(lib.normalizeTags([' A ', 'a', '', 'B']), ['A', 'B']);
  assert.deepEqual(lib.normalizeTags(null), []);
});

test('filter by query, chat, kind, date, tags (AND)', () => {
  assert.equal(lib.filterItems(items, { query: 'PUMP' }).length, 1);
  assert.equal(lib.filterItems(items, { query: '14/f' }).length, 1);
  assert.equal(lib.filterItems(items, { chat: 'Site A' }).length, 2);
  assert.equal(lib.filterItems(items, { kind: 'video' }).length, 1);
  assert.equal(lib.filterItems(items, { from: 1500, to: 2500 }).length, 1);
  assert.equal(lib.filterItems(items, { tags: ['urgent', 'checked'] }).length, 1);
  assert.equal(lib.filterItems(items, { tags: ['deleted'] }).length, 1);
  assert.equal(lib.filterItems(items, {}).length, 3);
});

test('collectTags counts auto + manual tags', () => {
  const tags = lib.collectTags(items);
  assert.equal(tags.find((x) => x.tag === 'urgent').count, 2);
  assert.equal(tags.find((x) => x.tag === 'Site A').count, 2);
});

test('normalizeTs converts WhatsApp seconds to ms, keeps ms, falls back', () => {
  const ms = Date.UTC(2026, 11, 21, 7, 0, 0);
  assert.equal(lib.normalizeTs(Math.floor(ms / 1000)), ms); // seconds
  assert.equal(lib.normalizeTs(String(Math.floor(ms / 1000))), ms); // numeric string
  assert.equal(lib.normalizeTs(ms), ms); // already ms
  assert.equal(lib.normalizeTs(new Date(ms).toISOString()), ms); // ISO string
  assert.equal(lib.normalizeTs(null, ms), ms); // fallback mtime
  assert.equal(lib.normalizeTs(0, ms), ms);
  assert.equal(lib.normalizeTs('garbage', ms), ms);
  assert.equal(lib.normalizeTs(undefined), 0);
  // Regression: seconds must not land in 1970
  assert.equal(new Date(lib.normalizeTs(1766300400)).getFullYear(), 2025);
});

test('groupByDate groups consecutive items', () => {
  const groups = lib.groupByDate(items.map((i) => ({ ...i, ts: i.ts + Date.UTC(2026, 11, 21) })));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].items.length, 3);
});
