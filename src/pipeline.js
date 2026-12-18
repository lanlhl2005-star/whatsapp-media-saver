import fs from 'node:fs';
import path from 'node:path';
import {
  buildMsgKey,
  getProcessed,
  getProcessedByMessage,
  markProcessedDeleted,
  upsertProcessed,
  insertTextCache,
  listRecentTexts,
  listSavedMediaForContextRefresh,
  pruneTextCache,
  setMeta,
  getMeta,
} from './db.js';
import { classifyMessage, extractRevokeKey, shouldSaveMediaKind } from './media-types.js';
import {
  extractCaption,
  extractPlainText,
  resolveFileLabel,
} from './nearest-text.js';
import {
  assembleMediaContext,
  hasContextContent,
  writeMediaContextFiles,
} from './media-context.js';
import {
  nextAvailableFileName,
  buildFileStem,
  extensionFromMeta,
} from './naming.js';
import { deletedRelativeDir, resolveDestination } from './paths.js';
import { downloadToFile, downloadWithRetry } from './session.js';
import { createDownloadQueue } from './download-queue.js';
import { touchHeartbeat } from './heartbeat.js';
import {
  createLidPhoneCache,
  jidIsGroup,
  pickPreferredSenderJid,
  resolveFolderSender,
  textCacheSenderKey,
} from './sender.js';

/**
 * In-memory ring of recent texts (also persisted to SQLite).
 */
function createTextWindow(maxPerChat = 200) {
  /** @type {Map<string, object[]>} */
  const byChat = new Map();

  return {
    push(entry) {
      const list = byChat.get(entry.chatId) || [];
      list.push(entry);
      if (list.length > maxPerChat) list.splice(0, list.length - maxPerChat);
      byChat.set(entry.chatId, list);
    },
    list(chatId) {
      return byChat.get(chatId) || [];
    },
  };
}

function messageTs(msg) {
  const t = Number(msg.messageTimestamp);
  if (Number.isFinite(t)) return t < 1e12 ? t : Math.floor(t / 1000);
  return Math.floor(Date.now() / 1000);
}

/**
 * @param {object} ctx
 */
export function createPipeline(ctx) {
  const {
    config,
    db,
    sock,
    logger,
    saveRoot,
    tmpDir,
  } = ctx;

  const queue = createDownloadQueue({
    concurrency: config.maxConcurrentDownloads || 2,
    logger,
  });
  const textWindow = createTextWindow();
  const lidPhoneCache = createLidPhoneCache();
  /** @type {Map<string, string>} chatJid -> group subject */
  const groupNames = new Map();
  // Message keys deleted for everyone before their download finished.
  const deletedBeforeSave = new Set();
  let catchingUp = false;

  async function refreshNewsletterName(jid) {
    if (groupNames.has(jid)) return groupNames.get(jid);
    let name = `newsletter_${jid.split('@')[0]}`;
    try {
      const meta = await sock.newsletterMetadata?.('jid', jid);
      name = meta?.name || meta?.subject || name;
    } catch (err) {
      logger.warn({ jid, err: err.message }, 'Could not fetch newsletter metadata');
    }
    groupNames.set(jid, name);
    return name;
  }

  async function refreshGroupName(jid) {
    if (!jidIsGroup(jid)) return null;
    if (groupNames.has(jid)) return groupNames.get(jid);
    try {
      const meta = await sock.groupMetadata(jid);
      const subject = meta?.subject || jid;
      groupNames.set(jid, subject);
      return subject;
    } catch (err) {
      logger.warn({ jid, err: err.message }, 'Could not fetch group metadata');
      const fallback = `group_${jid.split('@')[0]}`;
      groupNames.set(jid, fallback);
      return fallback;
    }
  }

  function mergeTextsForChat(chatId, senderKey, aroundTs) {
    const memTexts = textWindow.list(chatId);
    const nearestCap = config.nearestTextMaxMessages || 15;
    const contextCap = config.contextMaxMessages || 5;
    let dbTexts = [];
    try {
      dbTexts = listRecentTexts(db, {
        chatId,
        sender: senderKey,
        beforeTs: aroundTs,
        limit: Math.max(40, nearestCap * 3, contextCap * 4),
      });
    } catch {
      dbTexts = [];
    }
    return [...dbTexts, ...memTexts];
  }

  function persistMediaContext({
    absoluteFolder,
    relativeDir,
    mediaFileName,
    mediaType,
    caption,
    chatId,
    senderKey,
    mediaTs,
    mediaMessageId,
  }) {
    try {
      const merged = mergeTextsForChat(chatId, senderKey, mediaTs);
      const ctx = assembleMediaContext({
        caption,
        chatId,
        sender: senderKey,
        mediaTs,
        mediaMessageId,
        texts: merged,
        maxMessages: config.contextMaxMessages,
        maxMinutes: config.contextMaxMinutes,
      });
      if (!hasContextContent(ctx)) return null;
      return writeMediaContextFiles(absoluteFolder, ctx, {
        timeZone: config.timezone,
        mediaFile: mediaFileName || null,
        mediaType: mediaType || null,
        folderPath: relativeDir || null,
      });
    } catch (err) {
      logger.warn(
        { err: err?.message, folder: absoluteFolder },
        'media context write failed',
      );
      return null;
    }
  }

  /**
   * When later same-sender text arrives, refresh description.txt for recent
   * saved media in the after-window (no re-download).
   */
  function refreshContextAfterText({ chatId, senderKey, textTs }) {
    const windowSec = (config.contextMaxMinutes || 15) * 60;
    let rows = [];
    try {
      rows = listSavedMediaForContextRefresh(db, {
        chatId,
        sender: senderKey,
        aroundTs: textTs,
        windowSec,
        limit: 20,
      });
    } catch (err) {
      logger.warn({ err: err?.message }, 'context refresh query failed');
      return;
    }
    for (const row of rows) {
      if (!row.folder_path || !Number.isFinite(row.ts)) continue;
      // Only media strictly before this text (after-context)
      if (row.ts >= textTs) continue;
      const absoluteFolder = path.join(saveRoot, row.folder_path);
      const mediaFileName = row.file_path
        ? path.basename(row.file_path)
        : null;
      // Prefer caption already written in meta.json; fall back to text-cache own msg
      let caption = null;
      try {
        const metaPath = path.join(absoluteFolder, 'meta.json');
        if (fs.existsSync(metaPath)) {
          const prev = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          if (typeof prev?.caption === 'string' && prev.caption.trim()) {
            caption = prev.caption.trim();
          }
        }
      } catch {
        /* ignore corrupt meta */
      }
      if (!caption) {
        try {
          const around = mergeTextsForChat(chatId, senderKey, row.ts);
          const own = around.find(
            (t) => t.messageId && t.messageId === row.message_id,
          );
          if (own?.text) caption = own.text;
        } catch {
          /* ignore */
        }
      }
      persistMediaContext({
        absoluteFolder,
        relativeDir: row.folder_path,
        mediaFileName,
        mediaType: row.media_type,
        caption,
        chatId,
        senderKey,
        mediaTs: row.ts,
        mediaMessageId: row.message_id,
      });
    }
  }

  async function rememberText(msg) {
    const key = msg.key || {};
    if (key.fromMe) return;
    const classified = classifyMessage(msg.message);
    let text = null;
    let isPlainText = false;
    if (classified.kind === 'text') {
      text = extractPlainText(classified.content);
      isPlainText = Boolean(text);
    } else if (classified.content) {
      // Captions / document titles as naming context for later media from same sender
      text = extractCaption(classified.content);
    }
    if (!text) return;

    const chatId = key.remoteJid;
    const resolved = await resolveFolderSender(msg, sock, lidPhoneCache);
    const sender = textCacheSenderKey(
      resolved.folderSender,
      resolved.senderJid || pickPreferredSenderJid(msg),
    );
    const ts = messageTs(msg);
    const entry = { chatId, sender, ts, text, messageId: key.id };
    textWindow.push(entry);
    try {
      insertTextCache(db, entry);
    } catch (err) {
      logger.warn({ err: err.message }, 'text cache insert failed');
    }

    // Plain text after a recent media save → refresh that folder's description
    if (isPlainText) {
      refreshContextAfterText({ chatId, senderKey: sender, textTs: ts });
    }
  }


  function writeFlagsFile(folder, flags) {
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(
        path.join(folder, 'flags.json'),
        JSON.stringify(flags, null, 2) + '\n',
        'utf8',
      );
    } catch (err) {
      logger.warn({ err: err?.message, folder }, 'flags.json write failed');
    }
  }

  function moveSavedToDeleted(row) {
    if (!row?.folder_path) return false;
    const deletedAt = Math.floor(Date.now() / 1000);
    const fromDir = path.join(saveRoot, row.folder_path);
    let targetRelDir = deletedRelativeDir(row.folder_path);
    let targetDir = path.join(saveRoot, targetRelDir);
    if (path.resolve(fromDir) === path.resolve(targetDir)) {
      markProcessedDeleted(db, row.msg_key, { deletedAt });
      return true;
    }
    if (fs.existsSync(targetDir)) {
      let i = 2;
      while (fs.existsSync(`${targetDir}__${i}`)) i += 1;
      targetDir = `${targetDir}__${i}`;
      targetRelDir = path.relative(saveRoot, targetDir);
    }
    try {
      if (fs.existsSync(fromDir)) {
        fs.mkdirSync(path.dirname(targetDir), { recursive: true });
        fs.renameSync(fromDir, targetDir);
      } else {
        fs.mkdirSync(targetDir, { recursive: true });
      }
    } catch (err) {
      logger.error({ err: err?.message, msgKey: row.msg_key }, 'move to _deleted failed');
      return false;
    }
    const fileName = row.file_path ? path.basename(row.file_path) : null;
    markProcessedDeleted(db, row.msg_key, {
      folderPath: targetRelDir,
      filePath: fileName ? path.join(targetRelDir, fileName) : null,
      deletedAt,
    });
    writeFlagsFile(targetDir, {
      viewOnce: Boolean(row.is_view_once),
      deletedAt: new Date(deletedAt * 1000).toISOString(),
    });
    logger.info({ msgKey: row.msg_key, folder: targetRelDir }, 'moved deleted media to _deleted');
    return true;
  }

  function handleRevoke(revokedKey) {
    if (!revokedKey?.remoteJid || !revokedKey?.id) return false;
    const row = getProcessedByMessage(db, revokedKey.remoteJid, revokedKey.id);
    if (!row) {
      // Download may not have started/finished yet; remember by message id.
      deletedBeforeSave.add(`revoked:${revokedKey.remoteJid}|${revokedKey.id}`);
      logger.debug({ id: revokedKey.id }, 'revoke for unknown media — remembered');
      return false;
    }
    if (row.status === 'saved') return moveSavedToDeleted(row);
    deletedBeforeSave.add(row.msg_key);
    markProcessedDeleted(db, row.msg_key, {
      deletedAt: Math.floor(Date.now() / 1000),
    });
    return true;
  }

  async function handleIncomingMedia(msg) {
    const key = msg.key || {};
    const classified = classifyMessage(msg.message);
    logger.info(
      {
        id: key.id,
        fromMe: Boolean(key.fromMe),
        chat: key.remoteJid?.split('@')[1] || null,
        kind: classified.kind,
        contentType: classified.contentType,
        viewOnce: classified.isViewOnce,
      },
      'incoming message',
    );
    if (key.fromMe) return; // incoming only
    if (!msg.message) return;
    if (
      !config.saveNewsletterMedia &&
      typeof key.remoteJid === 'string' &&
      key.remoteJid.endsWith('@newsletter')
    ) {
      logger.debug({ id: key.id }, 'skip newsletter media');
      return;
    }

    await rememberText(msg);

    if (!shouldSaveMediaKind(classified.kind, config.mediaTypes)) {
      logger.debug({ kind: classified.kind, id: key.id }, 'skip media type');
      return;
    }

    const msgKey = buildMsgKey(key);
    const existing = getProcessed(db, msgKey);
    if (existing?.status === 'saved') {
      logger.debug({ msgKey }, 'already saved — skip');
      return;
    }
    if (existing?.status === 'skipped') return;

    const chatId = key.remoteJid;
    const isGroup = jidIsGroup(chatId);
    const resolved = await resolveFolderSender(msg, sock, lidPhoneCache);
    const senderPhone = resolved.folderSender;
    const senderKey = textCacheSenderKey(
      senderPhone,
      resolved.senderJid || pickPreferredSenderJid(msg),
    );
    const ts = messageTs(msg);
    const originalFileName =
      classified.content?.fileName || classified.content?.filename || null;
    const caption = extractCaption(classified.content);
    const shortId = (key.id || 'unknown').slice(-8);

    const merged = mergeTextsForChat(chatId, senderKey, ts);
    const fileLabel = resolveFileLabel({
      caption,
      chatId,
      sender: senderKey,
      mediaTs: ts,
      texts: merged,
      maxMessages: config.nearestTextMaxMessages,
      maxMinutes: config.nearestTextMaxMinutes,
      originalFileName,
    });

    const isNewsletter = typeof chatId === 'string' && chatId.endsWith('@newsletter');
    const groupName = isGroup
      ? await refreshGroupName(chatId)
      : isNewsletter
        ? await refreshNewsletterName(chatId)
        : null;
    const dest = resolveDestination({
      saveRoot,
      isGroup: isGroup || isNewsletter,
      groupName,
      when: ts,
      senderPhone,
      fileLabel,
      shortMsgId: shortId,
      mimetype: classified.content?.mimetype,
      originalFileName,
      mediaType: classified.kind,
      timeZone: config.timezone,
      category: classified.isViewOnce ? '_view_once' : null,
    });

    upsertProcessed(db, {
      msg_key: msgKey,
      remote_jid: chatId,
      message_id: key.id,
      from_me: false,
      participant: key.participant || key.participantPn || null,
      sender: senderPhone,
      ts,
      media_type: classified.kind,
      folder_path: dest.relativeDir,
      file_path: dest.relativeFile,
      status: 'pending',
      error: null,
      retry_count: existing?.retry_count || 0,
      is_view_once: classified.isViewOnce ? 1 : 0,
      deleted_at: existing?.deleted_at ?? null,
    });

    await queue.enqueue(async () => {
      const tmpName = `${Date.now()}_${shortId}${dest.ext}`;
      const tmpPath = path.join(tmpDir, tmpName);
      try {
        await downloadWithRetry(() => downloadToFile(sock, msg, tmpPath, logger), { logger });
        fs.mkdirSync(dest.absoluteFolder, { recursive: true });
        // Re-check collision at commit time
        let finalAbs = dest.absoluteFile;
        if (fs.existsSync(finalAbs)) {
          const stem = buildFileStem(fileLabel, shortId);
          const ext = extensionFromMeta({
            mimetype: classified.content?.mimetype,
            fileName: originalFileName,
            mediaType: classified.kind,
          });
          const name = nextAvailableFileName(stem, ext, (n) =>
            fs.existsSync(path.join(dest.absoluteFolder, n)),
          );
          finalAbs = path.join(dest.absoluteFolder, name);
        }
        try {
          fs.renameSync(tmpPath, finalAbs);
        } catch (renameErr) {
          // Cross-device or locked tmp file: copy then remove instead.
          if (!['EXDEV', 'EPERM', 'EBUSY'].includes(renameErr?.code)) throw renameErr;
          fs.copyFileSync(tmpPath, finalAbs);
          fs.unlinkSync(tmpPath);
        }
        const relativeFile = path.relative(saveRoot, finalAbs);
        const relativeDir = path.relative(saveRoot, path.dirname(finalAbs));
        upsertProcessed(db, {
          msg_key: msgKey,
          remote_jid: chatId,
          message_id: key.id,
          from_me: false,
          participant: key.participant || key.participantPn || null,
          sender: senderPhone,
          ts,
          media_type: classified.kind,
          folder_path: relativeDir,
          file_path: relativeFile,
          status: 'saved',
          error: null,
          retry_count: existing?.retry_count || 0,
          is_view_once: classified.isViewOnce ? 1 : 0,
          deleted_at: existing?.deleted_at ?? null,
        });
        // Caption + same-sender before/after texts beside the media (Explorer-friendly)
        persistMediaContext({
          absoluteFolder: path.dirname(finalAbs),
          relativeDir,
          mediaFileName: path.basename(finalAbs),
          mediaType: classified.kind,
          caption,
          chatId,
          senderKey,
          mediaTs: ts,
          mediaMessageId: key.id,
        });
        writeFlagsFile(path.dirname(finalAbs), {
          viewOnce: Boolean(classified.isViewOnce),
          deletedAt: null,
        });
        const revokedId = `revoked:${chatId}|${key.id}`;
        if (deletedBeforeSave.has(msgKey) || deletedBeforeSave.has(revokedId) || existing?.deleted_at) {
          deletedBeforeSave.delete(msgKey);
          deletedBeforeSave.delete(revokedId);
          moveSavedToDeleted(getProcessed(db, msgKey));
        }
        logger.info(
          {
            file: relativeFile,
            type: classified.kind,
            sender: senderPhone,
            lid: resolved.lidJid || undefined,
          },
          'saved media',
        );
        setMeta(db, 'last_saved_ts', String(ts));
      } catch (err) {
        /* download / rename failure handled below */
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          /* ignore */
        }
        // Don't leave an empty per-media folder behind on failure.
        try {
          if (
            fs.existsSync(dest.absoluteFolder) &&
            fs.readdirSync(dest.absoluteFolder).length === 0
          ) {
            fs.rmdirSync(dest.absoluteFolder);
          }
        } catch {
          /* ignore */
        }
        const retries = (existing?.retry_count || 0) + 1;
        upsertProcessed(db, {
          msg_key: msgKey,
          remote_jid: chatId,
          message_id: key.id,
          from_me: false,
          participant: key.participant || key.participantPn || null,
          sender: senderPhone,
          ts,
          media_type: classified.kind,
          folder_path: dest.relativeDir,
          file_path: dest.relativeFile,
          status: 'failed',
          error: err?.message || String(err),
          retry_count: retries,
          is_view_once: classified.isViewOnce ? 1 : 0,
          deleted_at: existing?.deleted_at ?? null,
        });
        logger.error({ err: err?.message, msgKey, retries }, 'download failed');
      }
    });
  }

  function onMessagesUpsert(upsert) {
    const messages = upsert?.messages || [];
    for (const msg of messages) {
      const revokedKey = extractRevokeKey(msg.message);
      if (revokedKey) {
        try { handleRevoke(revokedKey); } catch (err) {
          logger.error({ err: err?.message }, 'handleRevoke error');
        }
        continue;
      }
      handleIncomingMedia(msg).catch((err) => {
        logger.error({ err: err?.message }, 'handleIncomingMedia error');
      });
    }
  }

  /**
   * Best-effort catch-up: prune caches, touch meta cursor, flush note.
   * Full history scrape is intentionally limited to avoid bulk read marks.
   */
  async function catchUp() {
    if (catchingUp) {
      logger.info('catch-up already running — skip');
      return { skipped: true };
    }
    catchingUp = true;
    try {
      pruneTextCache(db);
      const pending = queue.pending;
      const active = queue.active;
      setMeta(db, 'last_catchup_ts', String(Math.floor(Date.now() / 1000)));
      const last = getMeta(db, 'last_saved_ts');
      logger.info({ pending, active, lastSavedTs: last }, 'catch-up / health sweep');
      touchHeartbeat(config.heartbeatPath, {
        mode: 'run',
        pending,
        active,
        lastSavedTs: last,
      });
      return { pending, active, lastSavedTs: last };
    } finally {
      catchingUp = false;
    }
  }

  function attach() {
    sock.ev.on('messages.upsert', onMessagesUpsert);
    sock.ev.on('messages.update', (updates) => {
      for (const { key, update } of updates || []) {
        // WAMessageStubType.REVOKE = 1; some builds surface protocolMessage here.
        const revokedKey =
          update?.messageStubType === 1
            ? key
            : extractRevokeKey(update?.message);
        if (revokedKey) {
          try { handleRevoke(revokedKey); } catch (err) {
            logger.error({ err: err?.message }, 'handleRevoke error');
          }
        }
      }
    });
    // Cache group subjects when metadata events arrive
    sock.ev.on('groups.update', (updates) => {
      for (const u of updates || []) {
        if (u.id && u.subject) groupNames.set(u.id, u.subject);
      }
    });
    // LID ↔ phone mappings (Baileys 6.7.22+)
    sock.ev.on('chats.phoneNumberShare', (ev) => {
      if (ev?.lid && ev?.jid) lidPhoneCache.remember(ev.lid, ev.jid);
    });
    sock.ev.on('contacts.upsert', (contacts) => {
      for (const c of contacts || []) lidPhoneCache.rememberContact(c);
    });
    sock.ev.on('contacts.update', (contacts) => {
      for (const c of contacts || []) lidPhoneCache.rememberContact(c);
    });
  }

  return {
    attach,
    catchUp,
    handleIncomingMedia,
    handleRevoke,
    queue,
    lidPhoneCache,
  };
}
