import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deletedRelativeDir, resolveDestination } from '../src/paths.js';

test('view-once category prefixes the destination folder', () => {
  const saveRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-'));
  const dest = resolveDestination({
    saveRoot,
    isGroup: false,
    groupName: null,
    when: 1760000000,
    senderPhone: '+85291234567',
    fileLabel: 'photo',
    shortMsgId: 'ABC123',
    mimetype: 'image/jpeg',
    originalFileName: null,
    mediaType: 'image',
    timeZone: 'Asia/Hong_Kong',
    category: '_view_once',
  });
  assert.ok(dest.relativeDir.startsWith(`_view_once${path.sep}`));
  assert.equal(fs.existsSync(dest.absoluteFolder), false);
});

test('deletedRelativeDir prefixes _deleted once', () => {
  assert.equal(
    deletedRelativeDir(path.join('_view_once', 'folder')),
    path.join('_deleted', '_view_once', 'folder'),
  );
  assert.equal(
    deletedRelativeDir(path.join('_deleted', 'folder')),
    path.join('_deleted', 'folder'),
  );
});
