import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMessage,
  shouldSaveMediaKind,
  unwrapMessage,
} from '../src/media-types.js';

test('classifies image/video/document as saveable', () => {
  assert.equal(classifyMessage({ imageMessage: { mimetype: 'image/jpeg' } }).kind, 'image');
  assert.equal(classifyMessage({ videoMessage: { mimetype: 'video/mp4' } }).kind, 'video');
  assert.equal(
    classifyMessage({ documentMessage: { fileName: 'a.pdf' } }).kind,
    'document',
  );
  assert.equal(shouldSaveMediaKind('image'), true);
  assert.equal(shouldSaveMediaKind('video'), true);
  assert.equal(shouldSaveMediaKind('document'), true);
});

test('saves audio, ptt, sticker too (all media)', () => {
  assert.equal(classifyMessage({ audioMessage: { ptt: false } }).kind, 'audio');
  assert.equal(classifyMessage({ audioMessage: { ptt: true } }).kind, 'ptt');
  assert.equal(classifyMessage({ stickerMessage: {} }).kind, 'sticker');
  assert.equal(shouldSaveMediaKind('audio'), true);
  assert.equal(shouldSaveMediaKind('ptt'), true);
  assert.equal(shouldSaveMediaKind('sticker'), true);
  // View-once voice note is still saveable and flagged for segregation
  const vo = classifyMessage({
    viewOnceMessage: { message: { audioMessage: { ptt: true } } },
  });
  assert.equal(vo.kind, 'ptt');
  assert.equal(vo.isViewOnce, true);
});

test('unwraps ephemeral / view-once', () => {
  const inner = { imageMessage: { mimetype: 'image/png' } };
  const wrapped = { ephemeralMessage: { message: { viewOnceMessage: { message: inner } } } };
  assert.equal(unwrapMessage(wrapped).imageMessage.mimetype, 'image/png');
  assert.equal(classifyMessage(wrapped).kind, 'image');
});

test('flags view-once and extracts revoke key', async () => {
  const { extractRevokeKey } = await import('../src/media-types.js');
  const wrapped = {
    viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/jpeg' } } },
  };
  assert.equal(classifyMessage(wrapped).isViewOnce, true);
  assert.equal(classifyMessage({ imageMessage: {} }).isViewOnce, false);
  const key = { remoteJid: '85291234567@s.whatsapp.net', id: 'ABC123' };
  assert.deepEqual(
    extractRevokeKey({ protocolMessage: { type: 0, key } }),
    key,
  );
  assert.equal(extractRevokeKey({ conversation: 'hi' }), null);
});
