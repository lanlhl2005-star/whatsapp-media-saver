/**
 * Classify Baileys message content into media kinds.
 * Saves all downloadable media: image, video, document (incl. Excel/CAD),
 * audio, PTT/voice notes, and stickers. View-once / deleted segregation is
 * handled by the pipeline, not by skipping kinds here.
 */

export const ALL_MEDIA_KINDS = ['image', 'video', 'document', 'audio', 'ptt', 'sticker'];
const SAVE_KINDS = new Set(ALL_MEDIA_KINDS);

/**
 * Unwrap ephemeral / view-once wrappers to the inner message object.
 * @param {object|null|undefined} message
 */
export function unwrapMessage(message) {
  return unwrapMessageWithFlags(message).message;
}

export function unwrapMessageWithFlags(message) {
  if (!message || typeof message !== 'object') {
    return { message: null, isViewOnce: false, isEphemeral: false };
  }
  if (message.ephemeralMessage?.message) {
    const inner = unwrapMessageWithFlags(message.ephemeralMessage.message);
    return { ...inner, isEphemeral: true };
  }
  for (const key of [
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
  ]) {
    if (message[key]?.message) {
      const inner = unwrapMessageWithFlags(message[key].message);
      return { ...inner, isViewOnce: true };
    }
  }
  if (message.documentWithCaptionMessage?.message) {
    return unwrapMessageWithFlags(message.documentWithCaptionMessage.message);
  }
  if (message.editedMessage?.message) {
    return unwrapMessageWithFlags(message.editedMessage.message);
  }
  // Lottie (animated) stickers wrap a stickerMessage the same way.
  if (message.lottieStickerMessage?.message) {
    return unwrapMessageWithFlags(message.lottieStickerMessage.message);
  }
  return { message, isViewOnce: false, isEphemeral: false };
}

/**
 * Extract the key of a message deleted for everyone (revoke), if present.
 * Baileys delivers this as a protocolMessage with type REVOKE (0).
 */
export function extractRevokeKey(message) {
  const inner = unwrapMessage(message);
  const protocol = inner?.protocolMessage;
  if (!protocol?.key) return null;
  const type = protocol.type;
  if (type === 0 || type === 'REVOKE') return protocol.key;
  return null;
}

/**
 * @returns {{ kind: 'image'|'video'|'document'|'audio'|'sticker'|'ptt'|'text'|'other'|'none', content: object|null, contentType: string|null }}
 */
export function classifyMessage(message) {
  const { message: inner, isViewOnce, isEphemeral } =
    unwrapMessageWithFlags(message);
  const contentViewOnce = Boolean(
    inner?.imageMessage?.viewOnce ||
      inner?.videoMessage?.viewOnce ||
      inner?.audioMessage?.viewOnce ||
      inner?.documentMessage?.viewOnce ||
      inner?.stickerMessage?.viewOnce ||
      inner?.ptvMessage?.viewOnce,
  );
  const flags = { isViewOnce: isViewOnce || contentViewOnce, isEphemeral };
  if (!inner) return { kind: 'none', content: null, contentType: null, ...flags };

  if (inner.imageMessage) {
    return { kind: 'image', content: inner.imageMessage, contentType: 'imageMessage', ...flags };
  }
  if (inner.videoMessage) {
    // GIFs often arrive as videoMessage with gifPlayback — treat as video (saved)
    return { kind: 'video', content: inner.videoMessage, contentType: 'videoMessage', ...flags };
  }
  if (inner.ptvMessage) {
    // Video notes (round videos) carry a VideoMessage payload under ptvMessage.
    return { kind: 'video', content: inner.ptvMessage, contentType: 'ptvMessage', ...flags };
  }
  if (inner.documentMessage) {
    return { kind: 'document', content: inner.documentMessage, contentType: 'documentMessage', ...flags };
  }
  if (inner.audioMessage) {
    const ptt = Boolean(inner.audioMessage.ptt);
    return {
      kind: ptt ? 'ptt' : 'audio',
      content: inner.audioMessage,
      contentType: 'audioMessage',
      ...flags,
    };
  }
  if (inner.stickerMessage) {
    return { kind: 'sticker', content: inner.stickerMessage, contentType: 'stickerMessage', ...flags };
  }
  if (inner.conversation || inner.extendedTextMessage) {
    return { kind: 'text', content: inner, contentType: 'text', ...flags };
  }
  return { kind: 'other', content: inner, contentType: null, ...flags };
}

/**
 * Baileys' downloadMediaMessage does not recognise ptvMessage (video notes)
 * or lottieStickerMessage, so hand it an equivalent message with those keys
 * rewritten to videoMessage / stickerMessage. Wrappers (ephemeral,
 * view-once, document-with-caption) are preserved; the original message
 * object is not mutated. Returns the input unchanged when nothing matches.
 */
export function normalizeForDownload(message) {
  if (!message || typeof message !== 'object') return message;
  if (message.ptvMessage) {
    const { ptvMessage, ...rest } = message;
    return { ...rest, videoMessage: ptvMessage };
  }
  for (const key of [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'lottieStickerMessage',
  ]) {
    const inner = message[key]?.message;
    if (!inner) continue;
    const normalized = normalizeForDownload(inner);
    if (key === 'lottieStickerMessage') {
      // The inner content is the sticker itself; drop the wrapper.
      return normalized;
    }
    if (normalized !== inner) {
      return { ...message, [key]: { ...message[key], message: normalized } };
    }
    return message;
  }
  return message;
}

export function shouldSaveMediaKind(kind, allowed = ALL_MEDIA_KINDS) {
  const allow = new Set(allowed?.length ? allowed : [...SAVE_KINDS]);
  return allow.has(kind);
}

/**
 * Newsletter/channel media is unencrypted: no mediaKey, plain CDN file at
 * directPath (or an mmg.whatsapp.net url). Baileys' downloadMediaMessage
 * always tries to derive decryption keys and fails with
 * "Cannot derive from empty media key", so return a plain download URL
 * for such media, or null when normal encrypted download applies.
 */
export function plainMediaDownloadUrl(message) {
  const classified = classifyMessage(message);
  const content = classified.content;
  if (!content || typeof content !== 'object') return null;
  const key = content.mediaKey;
  const hasKey = key && (typeof key === 'string' ? key.length > 0 : key.length > 0);
  if (hasKey) return null;
  if (typeof content.url === 'string' && content.url.startsWith('https://mmg.whatsapp.net/')) {
    return content.url;
  }
  if (typeof content.directPath === 'string' && content.directPath.startsWith('/')) {
    return `https://mmg.whatsapp.net${content.directPath}`;
  }
  return null;
}
