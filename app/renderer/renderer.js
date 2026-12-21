'use strict';

const I18N = {
  'zh-TW': {
    tabHome: '主頁',
    tabGallery: '相簿',
    galAllKinds: '全部類型', galKindImage: '相片', galKindVideo: '影片',
    galKindAudio: '錄音', galKindDoc: '文件', galFrom: '由', galTo: '至',
    galRefresh: '重新整理', galEmpty: '沒有符合條件的媒體。',
    galSearch: '搜尋說明、傳送者、群組、標籤…',
    galAllChats: '全部群組／聯絡人', galCount: (n, total) => `${n} / ${total} 個項目`,
    galLoading: '載入中…',
    vRotate: '旋轉', vSlideshow: '投影片', vCopy: '複製圖片',
    vShowFolder: '在資料夾中顯示', vOpen: '用系統程式開啟',
    vInfo: '資訊', vClose: '關閉', vCopied: '已複製',
    vSender: '傳送者', vChat: '群組／聯絡人', vTime: '時間',
    vCaption: '說明', vPath: '路徑', vTags: '標籤',
    vAddTag: '新增標籤後按 Enter', vNearby: '附近訊息',
    tabConsole: '主控台',
    tabGuide: '使用指南',
    tabSettings: '設定',
    linkTitle: '連結 WhatsApp',
    linkStep1: '在手機開啟 WhatsApp → 設定 → 已連結的裝置',
    linkStep2: '點選「連結裝置」，用手機掃描下面的 QR code',
    linkStep3: '連結成功後，程式會自動開始儲存媒體',
    qrWaiting: '正在產生 QR code…',
    btnLink: '重新產生 QR code',
    controlTitle: '儲存控制',
    btnStart: '開始儲存',
    btnStop: '停止',
    btnOpenDir: '開啟儲存資料夾',
    statToday: '今日已儲存',
    statLast: '最後儲存',
    statDir: '儲存資料夾',
    btnPause: '暫停捲動',
    btnResume: '繼續捲動',
    btnClear: '清除',
    settingsTitle: '設定',
    setSaveDir: '媒體儲存資料夾',
    btnChooseDir: '選擇資料夾…',
    setTheme: '主題',
    themeSystem: '跟隨系統',
    themeLight: '淺色（白色）',
    themeDark: '深色',
    setAutoStart: '開機時自動啟動（在系統匣背景運行）',
    setTray: '關閉視窗時縮小到系統匣（繼續儲存）',
    btnUnlink: '取消連結此電腦',
    unlinkHint: '移除此電腦的 WhatsApp 連結，下次開啟需要重新掃描 QR code。已儲存的檔案不會被刪除。',
    unlinkConfirm: '確定要取消連結嗎？之後需要重新掃描 QR code 才能再儲存。',
    state: {
      unlinked: '未連結',
      linking: '等待掃描 QR code…',
      starting: '啟動中…',
      connected: '已連線，儲存中',
      stopped: '已停止',
      error: '發生錯誤',
    },
    savedToday: (n) => `今日 ${n} 個檔案`,
    guide: `
      <h3>這是什麼？</h3>
      <p>這個程式會把你 WhatsApp 收到的相片、影片、文件（包括 Excel、CAD）、錄音和貼圖，
      自動儲存到你選擇的資料夾，按群組和傳送者分類，檔名會用訊息的說明文字。</p>
      <h3>第一次使用</h3>
      <p>開啟程式後會顯示 QR code。用手機 WhatsApp → 設定 → 已連結的裝置 → 連結裝置，
      掃描 QR code。每位同事用自己的 WhatsApp 號碼連結，資料只儲存在自己的電腦。</p>
      <h3>日常使用</h3>
      <p>連結後程式會自動儲存。你可以關閉視窗，它會縮小到右下角系統匣繼續運行；
      右下角狀態列會顯示連線狀態和今日已儲存數量。在「設定」可更改儲存資料夾、
      開機自動啟動等選項。</p>
      <h3>檔案放在哪裡？</h3>
      <p>預設在「圖片\\WhatsApp Media」。群組媒體按群組名稱分類；
      被對方「為所有人刪除」的媒體會搬到 <b>_deleted</b> 資料夾；
      WhatsApp 頻道（Channel）的貼文不會儲存。</p>
      <h3>相簿</h3>
      <p>「相簿」分頁可瀏覽已儲存的媒體：用搜尋、日期、群組、類型和標籤篩選，
      點選縮圖開啟大圖（左右鍵切換、滾輪縮放、拖曳移動、旋轉、投影片）。
      可在資訊面板自行加標籤，方便日後搜尋。程式不提供刪除功能；
      如要刪除，按「在資料夾中顯示」，在檔案總管自行刪除。</p>
      <h3>已知限制</h3>
      <p><b>一次性（view-once）相片/影片無法儲存。</b>WhatsApp 不會把一次性媒體傳送到
      連結裝置（電腦），只能在手機上開啟，這是 WhatsApp 的限制，不是程式故障。
      如需保留，請對方以一般媒體重新傳送。</p>
      <h3>安裝時出現警告？</h3>
      <p>安裝程式沒有購買數碼簽署證書，Windows SmartScreen 可能顯示
      「Windows 已保護您的電腦／不明發行者」。點選「其他資訊」→「仍要執行」即可安裝，
      這是內部工具的正常情況。</p>
      <h3>注意事項</h3>
      <p>此工具以非官方方式連結 WhatsApp，理論上有被 WhatsApp 限制帳戶的風險，
      請自行衡量。程式不會傳送訊息，也不會把訊息標示為已讀。</p>`,
  },
  en: {
    tabHome: 'Home',
    tabGallery: 'Gallery',
    galAllKinds: 'All types', galKindImage: 'Photos', galKindVideo: 'Videos',
    galKindAudio: 'Audio', galKindDoc: 'Documents', galFrom: 'From', galTo: 'To',
    galRefresh: 'Refresh', galEmpty: 'No media matches the filters.',
    galSearch: 'Search caption, sender, chat, tags…',
    galAllChats: 'All chats', galCount: (n, total) => `${n} / ${total} items`,
    galLoading: 'Loading…',
    vRotate: 'Rotate', vSlideshow: 'Slideshow', vCopy: 'Copy image',
    vShowFolder: 'Show in folder', vOpen: 'Open with system app',
    vInfo: 'Info', vClose: 'Close', vCopied: 'Copied',
    vSender: 'Sender', vChat: 'Chat', vTime: 'Time',
    vCaption: 'Caption', vPath: 'Path', vTags: 'Tags',
    vAddTag: 'Add a tag, press Enter', vNearby: 'Nearby messages',
    tabConsole: 'Console',
    tabGuide: 'Guide',
    tabSettings: 'Settings',
    linkTitle: 'Link WhatsApp',
    linkStep1: 'On your phone, open WhatsApp → Settings → Linked devices',
    linkStep2: 'Tap "Link a device" and scan the QR code below',
    linkStep3: 'Once linked, saving starts automatically',
    qrWaiting: 'Generating QR code…',
    btnLink: 'Regenerate QR code',
    controlTitle: 'Saver control',
    btnStart: 'Start saving',
    btnStop: 'Stop',
    btnOpenDir: 'Open save folder',
    statToday: 'Saved today',
    statLast: 'Last saved',
    statDir: 'Save folder',
    btnPause: 'Pause scroll',
    btnResume: 'Resume scroll',
    btnClear: 'Clear',
    settingsTitle: 'Settings',
    setSaveDir: 'Media save folder',
    btnChooseDir: 'Choose folder…',
    setTheme: 'Theme',
    themeSystem: 'Follow system',
    themeLight: 'Light (white)',
    themeDark: 'Dark',
    setAutoStart: 'Start automatically when Windows starts (runs in tray)',
    setTray: 'Minimise to tray when window is closed (keep saving)',
    btnUnlink: 'Unlink this PC',
    unlinkHint:
      'Removes the WhatsApp link from this PC. You will need to scan a QR code again next time. Saved files are not deleted.',
    unlinkConfirm: 'Unlink this PC? You will need to scan a QR code again to resume saving.',
    state: {
      unlinked: 'Not linked',
      linking: 'Waiting for QR scan…',
      starting: 'Starting…',
      connected: 'Connected — saving',
      stopped: 'Stopped',
      error: 'Error',
    },
    savedToday: (n) => `${n} file(s) today`,
    guide: `
      <h3>What is this?</h3>
      <p>This app automatically saves media you receive on WhatsApp — photos, videos,
      documents (including Excel and CAD), voice notes and stickers — into a folder you
      choose, organised by group and sender, using captions as filenames.</p>
      <h3>First use</h3>
      <p>On first open a QR code is shown. On your phone: WhatsApp → Settings →
      Linked devices → Link a device, then scan the QR code. Each person links their
      own WhatsApp number; data stays on their own PC.</p>
      <h3>Everyday use</h3>
      <p>After linking, saving is automatic. Closing the window minimises it to the
      system tray (bottom-right) and it keeps saving; the status bar at the
      bottom-right shows connection state and today's count. Change the save folder
      and auto-start in Settings.</p>
      <h3>Where do files go?</h3>
      <p>By default <b>Pictures\\WhatsApp Media</b>. Group media is filed by group name;
      media deleted for everyone is moved to the <b>_deleted</b> folder;
      WhatsApp Channel posts are not saved.</p>
      <h3>Gallery</h3>
      <p>The Gallery tab browses saved media: filter by search, date, chat, type
      and tags; click a thumbnail for the large viewer (arrow keys to move,
      mouse wheel to zoom, drag to pan, rotate, slideshow). Add your own tags
      in the info panel to find things later. There is no delete button —
      use "Show in folder" and delete it yourself in Explorer.</p>
      <h3>Known limitation</h3>
      <p><b>View-once photos/videos cannot be saved.</b> WhatsApp does not deliver
      view-once media to linked devices (computers) — it can only be opened on the
      phone. This is a WhatsApp restriction, not an app fault. Ask the sender to
      resend as normal media if you need to keep it.</p>
      <h3>Warning during install?</h3>
      <p>The installer is not code-signed, so Windows SmartScreen may show
      "Windows protected your PC / Unknown publisher". Click "More info" →
      "Run anyway". This is normal for internal tools.</p>
      <h3>Please note</h3>
      <p>This tool links to WhatsApp through an unofficial method; there is a
      theoretical risk of WhatsApp restricting the account. Use at your own
      judgement. The app never sends messages or marks chats as read.</p>`,
  },
};

let lang = 'zh-TW';
let settings = {};
let status = { state: 'stopped', savedToday: 0 };
let paused = false;

const $ = (id) => document.getElementById(id);
const t = () => I18N[lang] || I18N['zh-TW'];

function applyLanguage() {
  document.documentElement.lang = lang === 'zh-TW' ? 'zh-Hant' : 'en';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (t()[key]) el.textContent = t()[key];
  });
  $('guide-body').innerHTML = t().guide;
  $('lang-zh').classList.toggle('active', lang === 'zh-TW');
  $('lang-en').classList.toggle('active', lang === 'en');
  $('btn-pause').textContent = paused ? t().btnResume : t().btnPause;
  renderStatus();
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const pref = ['system', 'light', 'dark'].includes(settings.theme)
    ? settings.theme
    : 'system';
  const resolved = pref === 'system' ? (darkQuery.matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = resolved;
  const select = $('set-theme');
  if (select && select.value !== pref) select.value = pref;
}
darkQuery.addEventListener('change', applyTheme);

function renderStatus() {
  applyTheme();
  const state = status.state || 'stopped';
  $('status-dot').className = `dot ${state}`;
  $('status-text').textContent = t().state[state] || state;
  $('status-saved').textContent = t().savedToday(status.savedToday || 0);
  $('stat-today').textContent = String(status.savedToday || 0);
  $('stat-last').textContent = status.lastSavedFile
    ? `${status.lastSavedFile}${status.lastSavedAt ? ' · ' + new Date(status.lastSavedAt).toLocaleTimeString() : ''}`
    : '—';
  $('stat-dir').textContent = settings.saveDir || '—';
  $('save-dir').value = settings.saveDir || '';
  $('set-autostart').checked = Boolean(settings.autoStart);
  $('set-tray').checked = Boolean(settings.minimizeToTray);

  const showLink = state === 'unlinked' || state === 'linking' || !status.linked;
  $('link-box').classList.toggle('hidden', !showLink);
  $('btn-start').disabled = state === 'connected' || state === 'starting' || state === 'linking';
  $('btn-stop').disabled = !(state === 'connected' || state === 'starting' || state === 'linking');

  const err = $('last-error');
  if (status.lastError) {
    err.textContent = status.lastError;
    err.classList.remove('hidden');
  } else {
    err.classList.add('hidden');
  }
}

function appendLog(entry) {
  const box = $('console');
  const line = document.createElement('div');
  line.className = entry.level;
  line.textContent = `[${new Date(entry.ts).toLocaleTimeString()}] ${entry.text}`;
  box.appendChild(line);
  while (box.children.length > 500) box.removeChild(box.firstChild);
  if (!paused) box.scrollTop = box.scrollHeight;
}

// Tabs
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((x) => x.classList.remove('active'));
    tab.classList.add('active');
    $(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

// Language toggle
async function setLanguage(next) {
  lang = next;
  settings = await window.wms.setSetting('language', next);
  applyLanguage();
}
$('lang-zh').addEventListener('click', () => setLanguage('zh-TW'));
$('lang-en').addEventListener('click', () => setLanguage('en'));

// Controls
$('btn-link').addEventListener('click', () => window.wms.startLink());
$('btn-start').addEventListener('click', () => window.wms.startDaemon());
$('btn-stop').addEventListener('click', () => window.wms.stopDaemon());
$('btn-open-dir').addEventListener('click', () => window.wms.openSaveDir());
$('btn-choose-dir').addEventListener('click', async () => {
  settings.saveDir = await window.wms.chooseSaveDir();
  renderStatus();
});
$('set-theme').addEventListener('change', async (e) => {
  settings = await window.wms.setSetting('theme', e.target.value);
  applyTheme();
  renderStatus();
});
$('set-autostart').addEventListener('change', async (e) => {
  settings = await window.wms.setSetting('autoStart', e.target.checked);
  renderStatus();
});
$('set-tray').addEventListener('change', async (e) => {
  settings = await window.wms.setSetting('minimizeToTray', e.target.checked);
  renderStatus();
});
$('btn-unlink').addEventListener('click', async () => {
  if (window.confirm(t().unlinkConfirm)) {
    await window.wms.unlink();
    await window.wms.startLink();
  }
});
$('btn-pause').addEventListener('click', () => {
  paused = !paused;
  $('btn-pause').textContent = paused ? t().btnResume : t().btnPause;
});
$('btn-clear').addEventListener('click', () => {
  $('console').innerHTML = '';
});

// Live updates from main
window.wms.onStatus((payload) => {
  status = payload;
  if (payload.settings) {
    settings = payload.settings;
    if (settings.language && settings.language !== lang) {
      lang = settings.language;
      applyLanguage();
      return;
    }
  }
  renderStatus();
});
window.wms.onLog(appendLog);
window.wms.onQr((dataUrl) => {
  const img = $('qr-img');
  if (dataUrl) {
    img.src = dataUrl;
    img.classList.remove('hidden');
    $('qr-waiting').classList.add('hidden');
  } else {
    img.classList.add('hidden');
    $('qr-waiting').classList.remove('hidden');
  }
});

// Initial state
window.wms.getState().then(({ status: s, settings: cfg, logs }) => {
  status = s;
  settings = cfg;
  lang = cfg.language || 'zh-TW';
  applyLanguage();
  logs.forEach(appendLog);
});
