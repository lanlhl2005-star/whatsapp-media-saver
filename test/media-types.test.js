import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMessage,
  normalizeForDownload,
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

test('video notes (ptvMessage) and lottie stickers are saveable media', () => {
  const ptv = classifyMessage({ ptvMessage: { mimetype: 'video/mp4' } });
  assert.equal(ptv.kind, 'video');
  assert.equal(ptv.contentType, 'ptvMessage');
  assert.equal(shouldSaveMediaKind(ptv.kind), true);

  const lottie = classifyMessage({
    lottieStickerMessage: { message: { stickerMessage: { mimetype: 'image/webp' } } },
  });
  assert.equal(lottie.kind, 'sticker');

  // View-once video note: still video, still flagged for _view_once.
  const vo = classifyMessage({
    viewOnceMessageV2: { message: { ptvMessage: { mimetype: 'video/mp4' } } },
  });
  assert.equal(vo.kind, 'video');
  assert.equal(vo.isViewOnce, true);
});

test('normalizeForDownload rewrites ptv/lottie keys without mutating input', () => {
  const ptv = { ptvMessage: { url: 'x', mediaKey: 'k' } };
  assert.deepEqual(normalizeForDownload(ptv), {
    videoMessage: { url: 'x', mediaKey: 'k' },
  });
  assert.deepEqual(ptv, { ptvMessage: { url: 'x', mediaKey: 'k' } });

  const wrapped = {
    viewOnceMessageV2: { message: { ptvMessage: { url: 'y' } } },
  };
  assert.deepEqual(normalizeForDownload(wrapped), {
    viewOnceMessageV2: { message: { videoMessage: { url: 'y' } } },
  });

  assert.deepEqual(
    normalizeForDownload({
      lottieStickerMessage: { message: { stickerMessage: { url: 'z' } } },
    }),
    { stickerMessage: { url: 'z' } },
  );

  const plain = { imageMessage: { url: 'a' } };
  assert.equal(normalizeForDownload(plain), plain);
});

test('content-level viewOnce flag is detected', () => {
  const c = classifyMessage({ imageMessage: { viewOnce: true, mimetype: 'image/jpeg' } });
  assert.equal(c.kind, 'image');
  assert.equal(c.isViewOnce, true);
});
