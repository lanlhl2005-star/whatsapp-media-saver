'use strict';
/**
 * Electron main process.
 *
 * Architecture: the existing CLI daemon (src/index.js) runs as a child
 * process under a bundled standalone node.exe — NOT Electron-as-node —
 * because better-sqlite3 is a native module built for plain Node's ABI.
 * Config is passed to the child via environment variables pointing into
 * the per-user AppData folder (app.getPath('userData')).
 */
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, nativeImage, nativeTheme, clipboard } =
  require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const galleryLib = require('./gallery-lib.cjs');

const isPackaged = app.isPackaged;

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
function daemonRoot() {
  // Packaged: resources/daemon (staged src + prod node_modules).
  // Dev: the repository root.
  return isPackaged
    ? path.join(process.resourcesPath, 'daemon')
    : path.resolve(__dirname, '..');
}

function nodeExe() {
  if (process.env.WMS_NODE) return process.env.WMS_NODE;
  if (isPackaged) return path.join(process.resourcesPath, 'node.exe');
  const vendored = path.join(__dirname, '..', 'vendor', 'node.exe');
  if (process.platform === 'win32' && fs.existsSync(vendored)) return vendored;
  return 'node'; // dev: use Node from PATH
}

function userDataDir() {
  return app.getPath('userData');
}
function authDir() {
  return path.join(userDataDir(), 'auth');
}
function settingsPath() {
  return path.join(userDataDir(), 'settings.json');
}

// ---------------------------------------------------------------------------
// Settings (userData/settings.json)
// ---------------------------------------------------------------------------
const DEFAULT_SETTINGS = {
  saveDir: null, // filled in after app ready (Pictures/WhatsApp Media)
  language: 'zh-TW',
  theme: 'system', // 'system' | 'light' | 'dark'
  autoStart: false,
  minimizeToTray: true,
};

let settings = { ...DEFAULT_SETTINGS };

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
  if (!settings.saveDir) {
    settings.saveDir = path.join(app.getPath('pictures'), 'WhatsApp Media');
  }
  if (!['zh-TW', 'en'].includes(settings.language)) settings.language = 'zh-TW';
  if (!['system', 'light', 'dark'].includes(settings.theme)) settings.theme = 'system';
  return settings;
}

function saveSettings() {
  fs.mkdirSync(userDataDir(), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2) + '\n', 'utf8');
}

function applyTheme() {
  // Drives prefers-color-scheme in the renderer ('system' follows Windows).
  nativeTheme.themeSource = settings.theme;
}

function applyAutoStart() {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(settings.autoStart),
      // Start hidden in the tray when auto-started.
      args: settings.autoStart ? ['--hidden'] : [],
    });
  } catch (err) {
    pushLog('warn', `auto-start setting failed: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Status + log streaming to renderer
// ---------------------------------------------------------------------------
let mainWindow = null;
let tray = null;
let isQuitting = false;

const status = {
  // 'unlinked' | 'linking' | 'starting' | 'connected' | 'stopped' | 'error'
  state: 'stopped',
  linked: false,
  savedToday: 0,
  savedDate: new Date().toDateString(),
  lastSavedFile: null,
  lastSavedAt: null,
  lastError: null,
};

const LOG_BUFFER_MAX = 500;
const logBuffer = [];

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function pushLog(level, text) {
  const entry = { ts: Date.now(), level, text };
  logBuffer.push(entry);
  if (logBuffer.length > LOG_BUFFER_MAX) logBuffer.shift();
  send('log', entry);
}

function setState(state, extra = {}) {
  Object.assign(status, extra, { state });
  send('status', { ...status, settings });
  updateTrayMenu();
}

function isLinked() {
  try {
    const creds = JSON.parse(
      fs.readFileSync(path.join(authDir(), 'creds.json'), 'utf8'),
    );
    // QR pairing sets creds.me.id; creds.registered is only set by
    // pairing-code registration, so accept either as linked.
    return Boolean(creds.me?.id || creds.registered);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Daemon child process
// ---------------------------------------------------------------------------
let child = null;
let childMode = null; // 'link' | 'run'
let qrTimer = null;
let lastQrMtime = 0;

function childEnv() {
  return {
    ...process.env,
    SAVE_ROOT: settings.saveDir,
    WMS_AUTH_DIR: authDir(),
    WMS_STATE_DB: path.join(userDataDir(), 'data', 'state.sqlite'),
    WMS_HEARTBEAT: path.join(userDataDir(), 'data', 'heartbeat.json'),
  };
}

function handleDaemonLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let obj = null;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    // Non-JSON output (QR art, pairing code banner, stack traces).
    if (!/^[█▄▀\s]+$/.test(trimmed)) pushLog('info', trimmed);
    return;
  }
  const level = obj.level >= 50 ? 'error' : obj.level >= 40 ? 'warn' : 'info';
  const msg = obj.msg || '';
  const detail = obj.file || obj.err || obj.folder || '';
  pushLog(level, detail ? `${msg} — ${detail}` : msg || trimmed);

  if (msg === 'WhatsApp linked-device session connected') {
    setState(childMode === 'link' ? 'linking' : 'connected', { lastError: null });
  } else if (msg === 'saved media') {
    const today = new Date().toDateString();
    if (status.savedDate !== today) {
      status.savedDate = today;
      status.savedToday = 0;
    }
    status.savedToday += 1;
    status.lastError = null; // a successful save clears the stale error
    status.lastSavedFile = obj.file || null;
    status.lastSavedAt = Date.now();
    send('status', { ...status, settings });
  } else if (level === 'error') {
    status.lastError = `${new Date().toLocaleTimeString()} ${obj.err || msg}`;
    send('status', { ...status, settings });
  }
}

function startChild(mode) {
  if (child) return false;
  const entry = path.join(daemonRoot(), 'src', 'index.js');
  fs.mkdirSync(authDir(), { recursive: true });
  fs.mkdirSync(path.join(userDataDir(), 'data'), { recursive: true });
  fs.mkdirSync(settings.saveDir, { recursive: true });

  childMode = mode;
  setState(mode === 'link' ? 'linking' : 'starting', { linked: isLinked() });
  pushLog('info', `Starting ${mode === 'link' ? 'link' : 'daemon'}…`);

  child = spawn(nodeExe(), [entry, mode], {
    cwd: daemonRoot(),
    env: childEnv(),
    windowsHide: true,
  });

  let buf = '';
  const onData = (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      handleDaemonLine(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  child.on('error', (err) => {
    pushLog('error', `Failed to start daemon: ${err.message}`);
    setState('error', { lastError: err.message });
  });

  child.on('exit', (code) => {
    const wasMode = childMode;
    child = null;
    childMode = null;
    stopQrPolling();
    send('qr', null);
    if (isQuitting) return;
    if (wasMode === 'link') {
      if (code === 0 && isLinked()) {
        pushLog('info', 'Linked successfully — starting saver.');
        setState('starting', { linked: true });
        startChild('run');
      } else {
        pushLog('error', `Linking ended (exit ${code}). Try again.`);
        setState('unlinked', { linked: isLinked() });
      }
    } else {
      pushLog(code === 0 ? 'info' : 'error', `Daemon stopped (exit ${code}).`);
      setState(isLinked() ? 'stopped' : 'unlinked', { linked: isLinked() });
    }
  });

  if (mode === 'link') startQrPolling();
  return true;
}

function stopChild() {
  return new Promise((resolve) => {
    if (!child) return resolve();
    const proc = child;
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    proc.once('exit', finish);
    try {
      proc.kill(); // SIGTERM; daemon handles it gracefully
    } catch {
      finish();
    }
    setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      finish();
    }, 5000);
  });
}

async function restartDaemon() {
  const wasRunning = childMode === 'run';
  await stopChild();
  if (wasRunning || isLinked()) startChild('run');
}

// QR image polling: daemon writes auth/qr.png, refreshing as codes rotate.
function startQrPolling() {
  stopQrPolling();
  lastQrMtime = 0;
  const qrPath = path.join(authDir(), 'qr.png');
  qrTimer = setInterval(() => {
    try {
      const stat = fs.statSync(qrPath);
      if (stat.mtimeMs !== lastQrMtime) {
        lastQrMtime = stat.mtimeMs;
        const data = fs.readFileSync(qrPath).toString('base64');
        send('qr', `data:image/png;base64,${data}`);
      }
    } catch {
      /* QR not written yet */
    }
  }, 700);
}
function stopQrPolling() {
  if (qrTimer) clearInterval(qrTimer);
  qrTimer = null;
}

// ---------------------------------------------------------------------------
// Window + tray
// ---------------------------------------------------------------------------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    title: 'WhatsApp Media Saver',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121a17' : '#f3f5f4',
    autoHideMenuBar: true,
    show: !process.argv.includes('--hidden'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (event) => {
    if (!isQuitting && settings.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function trayIcon() {
  // Simple generated icon (green rounded square) so no asset file is needed.
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const edge = x < 3 || y < 3 || x >= size - 3 || y >= size - 3;
      buf[i] = edge ? 0x07 : 0x25; // R
      buf[i + 1] = edge ? 0x5e : 0xd3; // G
      buf[i + 2] = edge ? 0x54 : 0x66; // B
      buf[i + 3] = 0xff; // A
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function updateTrayMenu() {
  if (!tray) return;
  const zh = settings.language === 'zh-TW';
  tray.setToolTip(`WhatsApp Media Saver — ${status.state}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: zh ? '開啟主視窗' : 'Open',
        click: () => {
          if (!mainWindow) createWindow();
          mainWindow.show();
          mainWindow.focus();
        },
      },
      {
        label: child
          ? zh
            ? '停止儲存'
            : 'Stop saver'
          : zh
            ? '開始儲存'
            : 'Start saver',
        click: async () => {
          if (child) await stopChild();
          else if (isLinked()) startChild('run');
          else {
            if (!mainWindow) createWindow();
            mainWindow.show();
            startChild('link');
          }
        },
      },
      { type: 'separator' },
      {
        label: zh ? '結束' : 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.on('double-click', () => {
    if (!mainWindow) createWindow();
    mainWindow.show();
    mainWindow.focus();
  });
  updateTrayMenu();
}

// ---------------------------------------------------------------------------
// Gallery: index scan, thumbnails, tags (meta.json), show-in-folder
// ---------------------------------------------------------------------------
const MEDIA_EXT = new Set(['.jpg','.jpeg','.png','.gif','.webp','.bmp','.heic','.heif',
  '.mp4','.mov','.mkv','.webm','.avi','.3gp','.ogg','.opus','.mp3','.m4a','.wav','.aac',
  '.pdf','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.zip','.dwg','.dxf','.txt','.csv']);
let galleryCache = null; // { saveDir, items }

function thumbDir() { return path.join(userDataDir(), 'gallery-thumbs'); }

function chatNameFromPath(filePath) {
  // Layout: <saveDir>/[group|sender]/... or <saveDir>/YYYY-MM-DD/<chat>/...
  const rel = path.relative(settings.saveDir, filePath);
  const parts = rel.split(path.sep).filter(Boolean);
  const skip = new Set(['_deleted', '_view_once']);
  for (const part of parts.slice(0, -1)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(part) || skip.has(part)) continue;
    return part;
  }
  return parts.length > 1 ? parts[0] : '';
}

function scanGallery() {
  const root = settings.saveDir;
  const items = [];
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    let meta = null;
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch { /* none */ }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { stack.push(full); continue; }
      const ext = path.extname(entry.name).toLowerCase();
      if (!MEDIA_EXT.has(ext)) continue;
      if (['description.txt'].includes(entry.name)) continue;
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      const isMetaFile = meta && meta.mediaFile === entry.name;
      const rel = path.relative(root, full);
      // mediaTs is WhatsApp seconds; normalize to ms, fall back to file mtime.
      const ts = galleryLib.normalizeTs(isMetaFile ? meta.mediaTs : null, stat.mtimeMs);
      items.push({
        id: crypto.createHash('sha1').update(full).digest('hex'),
        filePath: full,
        folderPath: dir,
        fileName: entry.name,
        kind: galleryLib.kindOf(entry.name, isMetaFile ? meta.mediaType : null),
        ts,
        size: stat.size,
        chatId: isMetaFile ? meta.chatId || null : null,
        chatName: chatNameFromPath(full),
        sender: isMetaFile ? meta.sender || null : null,
        caption: isMetaFile ? meta.caption || null : null,
        lines: isMetaFile && Array.isArray(meta.lines) ? meta.lines : [],
        tags: isMetaFile ? galleryLib.normalizeTags(meta.tags) : [],
        viewOnce: rel.split(path.sep).includes('_view_once'),
        deleted: rel.split(path.sep).includes('_deleted'),
        hasMeta: Boolean(isMetaFile),
      });
    }
  }
  items.sort((a, b) => b.ts - a.ts);
  galleryCache = { saveDir: root, items };
  return items;
}

function galleryItems(refresh) {
  if (refresh || !galleryCache || galleryCache.saveDir !== settings.saveDir) return scanGallery();
  return galleryCache.items;
}

function thumbPathFor(item) {
  const key = crypto.createHash('sha1').update(`${item.filePath}|${item.size}|${item.ts}`).digest('hex');
  return path.join(thumbDir(), `${key}.jpg`);
}

async function thumbnailDataUrl(item) {
  if (item.kind !== 'image') return null;
  // nativeImage cannot decode WebP (WhatsApp stickers) and flattens GIF;
  // serve the original file directly (renderer CSP allows file: images).
  const ext = path.extname(item.fileName).toLowerCase();
  if (ext === '.webp' || ext === '.gif') {
    return require('node:url').pathToFileURL(item.filePath).href;
  }
  const cached = thumbPathFor(item);
  try {
    return `data:image/jpeg;base64,${fs.readFileSync(cached).toString('base64')}`;
  } catch { /* generate below */ }
  try {
    const img = nativeImage.createFromPath(item.filePath);
    // Undecodable format (e.g. HEIC): fall back to the original file.
    if (img.isEmpty()) return require('node:url').pathToFileURL(item.filePath).href;
    const { width, height } = img.getSize();
    const scale = Math.min(1, 320 / Math.max(width, height));
    const thumb = scale < 1
      ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale) })
      : img;
    const jpeg = thumb.toJPEG(80);
    fs.mkdirSync(thumbDir(), { recursive: true });
    fs.writeFileSync(cached, jpeg);
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch { return require('node:url').pathToFileURL(item.filePath).href; }
}

function registerGalleryIpc() {
  ipcMain.handle('gallery-list', (_e, refresh) => {
    const items = galleryItems(Boolean(refresh));
    return {
      items,
      chats: [...new Set(items.map((i) => i.chatName).filter(Boolean))].sort(),
      tags: galleryLib.collectTags(items),
    };
  });
  ipcMain.handle('gallery-thumb', async (_e, id) => {
    const item = galleryItems(false).find((i) => i.id === id);
    return item ? thumbnailDataUrl(item) : null;
  });
  ipcMain.handle('gallery-file-url', (_e, id) => {
    const item = galleryItems(false).find((i) => i.id === id);
    if (!item) return null;
    // file:// URL for viewer <img>/<video>; renderer CSP allows file: media.
    return require('node:url').pathToFileURL(item.filePath).href;
  });
  ipcMain.handle('gallery-set-tags', (_e, id, tags) => {
    const item = galleryItems(false).find((i) => i.id === id);
    if (!item) return null;
    const metaPath = path.join(item.folderPath, 'meta.json');
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch { /* create */ }
    meta.tags = galleryLib.normalizeTags(tags);
    if (!meta.mediaFile) meta.mediaFile = item.fileName;
    fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    item.tags = meta.tags;
    return item.tags;
  });
  ipcMain.handle('gallery-show-in-folder', (_e, id) => {
    const item = galleryItems(false).find((i) => i.id === id);
    if (item) shell.showItemInFolder(item.filePath);
    return Boolean(item);
  });
  ipcMain.handle('gallery-open-external', (_e, id) => {
    const item = galleryItems(false).find((i) => i.id === id);
    return item ? shell.openPath(item.filePath) : 'not found';
  });
  ipcMain.handle('gallery-copy-image', (_e, id) => {
    const item = galleryItems(false).find((i) => i.id === id);
    if (!item || item.kind !== 'image') return false;
    const img = nativeImage.createFromPath(item.filePath);
    if (img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
function registerIpc() {
  registerGalleryIpc();
  ipcMain.handle('get-state', () => ({
    status: { ...status, linked: isLinked() },
    settings,
    logs: logBuffer,
  }));

  ipcMain.handle('start-link', () => {
    if (!child) startChild('link');
    return true;
  });

  ipcMain.handle('start-daemon', () => {
    if (!child && isLinked()) startChild('run');
    return true;
  });

  ipcMain.handle('stop-daemon', async () => {
    await stopChild();
    setState(isLinked() ? 'stopped' : 'unlinked', { linked: isLinked() });
    return true;
  });

  ipcMain.handle('choose-save-dir', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: settings.saveDir,
    });
    if (result.canceled || !result.filePaths[0]) return settings.saveDir;
    settings.saveDir = result.filePaths[0];
    saveSettings();
    pushLog('info', `Save folder changed to ${settings.saveDir}`);
    send('status', { ...status, settings });
    if (childMode === 'run') await restartDaemon();
    return settings.saveDir;
  });

  ipcMain.handle('set-setting', async (_event, key, value) => {
    if (!['language', 'theme', 'autoStart', 'minimizeToTray'].includes(key)) return settings;
    if (key === 'theme' && !['system', 'light', 'dark'].includes(value)) return settings;
    settings[key] = value;
    saveSettings();
    if (key === 'theme') applyTheme();
    if (key === 'autoStart') applyAutoStart();
    if (key === 'language') updateTrayMenu();
    send('status', { ...status, settings });
    return settings;
  });

  ipcMain.handle('unlink', async () => {
    await stopChild();
    fs.rmSync(authDir(), { recursive: true, force: true });
    pushLog('info', 'Unlinked. WhatsApp session removed from this PC.');
    setState('unlinked', { linked: false });
    return true;
  });

  ipcMain.handle('open-save-dir', () => {
    fs.mkdirSync(settings.saveDir, { recursive: true });
    return shell.openPath(settings.saveDir);
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) createWindow();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    loadSettings();
    saveSettings();
    applyTheme();
    applyAutoStart();
    registerIpc();
    createWindow();
    createTray();

    status.linked = isLinked();
    if (status.linked) {
      startChild('run');
    } else {
      // First open: go straight to the QR linking screen.
      startChild('link');
    }
  });

  app.on('window-all-closed', () => {
    // Keep running in the tray on Windows; only Quit exits.
    if (!settings.minimizeToTray) {
      isQuitting = true;
      app.quit();
    }
  });

  app.on('before-quit', async (event) => {
    if (child && !isQuitting) {
      event.preventDefault();
      isQuitting = true;
      await stopChild();
      app.quit();
    }
  });
}
