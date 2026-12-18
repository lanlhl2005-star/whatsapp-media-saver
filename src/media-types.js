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
  const flags = { isViewOnce, isEphemeral };
  if (!inner) return { kind: 'none', content: null, contentType: null, ...flags };

  if (inner.imageMessage) {
    return { kind: 'image', content: inner.imageMessage, contentType: 'imageMessage', ...flags };
  }
  if (inner.videoMessage) {
    // GIFs often arrive as videoMessage with gifPlayback — treat as video (saved)
    return { kind: 'video', content: inner.videoMessage, contentType: 'videoMessage', ...flags };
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

export function shouldSaveMediaKind(kind, allowed = ALL_MEDIA_KINDS) {
  const allow = new Set(allowed?.length ? allowed : [...SAVE_KINDS]);
  return allow.has(kind);
}
