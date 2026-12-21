# WhatsApp media saver (Windows MVP)

Local **linked-device** archive for WhatsApp. Uses [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys) over a WebSocket — **no Chromium**, no phone-session takeover. Saves **all incoming media** — images, videos, documents (including Excel and CAD files), audio, voice notes, and stickers — under:

```text
F:\Scan\whatsapp media
```

Phone WhatsApp (and Desktop) stay usable as your primary session.

## Gallery （相簿）

The Windows app has a **Gallery / 相簿** tab: browse saved media in a thumbnail
grid grouped by date; filter by search text (caption/sender/chat/tags), date
range, chat, media type, and tag chips (auto tags from chat/sender/type/
view-once/deleted plus your own manual tags, stored in each folder's
`meta.json` `tags` array). Click a thumbnail for a Windows-Photos-style
viewer: previous/next (arrow keys), filmstrip, mouse-wheel zoom, drag to pan,
double-click zoom, rotate, slideshow, info panel with tag editor, copy image,
open with system app, and **Show in folder** (right-click a thumbnail also
does this). There is deliberately **no delete button** — use Show in folder
and delete in Explorer yourself. Videos play inline; documents/audio open
with the system app.

> **Cloud / CI note:** Do **not** scan a QR from this cloud agent. Copy the app to your always-on Windows PC and run `npm run link` there.

## Requirements

- **Windows** always-on PC (boot/logon Task Scheduler)
- **Node.js 20.9+** (`node -v`) — `@whiskeysockets/baileys@6.7.22` (security floor). A `postinstall` patch rewrites Baileys’ JSON import attributes so **Node 20.9** works (unpatched Baileys 6.7.19+ needs Node 20.10+)
- Disk path `F:\Scan\whatsapp media` (or override `SAVE_ROOT`)
- WhatsApp phone with spare **Linked devices** slot

## Install (on the Windows PC)

1. Copy this folder to the PC, e.g. `C:\Apps\whatsapp-media-saver\`.
2. Open **Command Prompt** or **PowerShell** in that folder:

```bat
node -v
npm install
```

3. Confirm save root (default already set in `config.json`):

```json
{
  "saveRoot": "F:\\Scan\\whatsapp media"
}
```

Override without editing the file:

```bat
set SAVE_ROOT=F:\Scan\whatsapp media
```

Or copy `config.example.json` → `config.local.json` and edit.

## Link once (QR or pairing code)

Do this on the **Windows PC**, not in the cloud.

### QR (default)

1. On the phone, open **WhatsApp → Settings → Linked devices → Link a device** *before* or as soon as the QR appears.
2. In the app folder:

```bat
npm run link
```

3. A QR prints in the terminal **and** is written to `auth\qr.png` (open that PNG if the terminal QR is hard to scan).
4. Scan the **latest** QR quickly. WhatsApp often closes with status **515** (restart required) during pairing — that is **normal**. The link process stays running, reconnects, and prints a **fresh** QR; scan the new one (ignore any earlier QR).
5. Wait up to **10 minutes** (heartbeat logs every 30s). Only exit on success, true `loggedOut`, or Ctrl+C.
6. Confirm the new device appears in Linked devices. Credentials persist under `auth\` — **do not commit or sync `auth\` to cloud shares.**

### Pairing code (if QR is awkward)

Use digits with country code, **no** `+` or spaces (E.164):

```bat
npm run link -- --phone 85291234567
```

Or:

```bat
set WMS_PHONE=85291234567
npm run link
```

Then on the phone: **Linked devices → Link with phone number** → enter the code printed in the console (and still wait through any 515 reconnect).

### When to delete `auth\`

- **Do not** delete `auth\` just because you saw 515 or a timeout mid-scan — clear only after a failed attempt if you want a clean slate, or when WhatsApp reports **`loggedOut`** / you unlinked the device.
- Re-link after logout: delete or quarantine `auth\`, then run `npm run link` again.

## Start the daemon

```bat
npm start
```

Leaves a long-lived process open. Incoming media is downloaded as it arrives. Every **10 minutes** the process also runs an internal catch-up/health sweep and refreshes `data\heartbeat.json`.

### CLI

| Command | npm script | Purpose |
| --- | --- | --- |
| `link` | `npm run link` | QR / pairing-code link (10 min wait; reconnects on 515) |
| `run` | `npm start` | Persistent saver daemon |
| `health` | `npm run health` | Exit `0` if heartbeat fresh; else `1` |
| `catchup` | `npm run catchup` | Report cursor + daemon heartbeat |

```bat
node src\index.js help
npm run link -- --phone 85291234567
```

## View-once media and companion identity

WhatsApp withholds view-once media from web/desktop-class linked devices.
Setting `companionIdentity: "android"` pairs as an Android companion so
view-once photos/videos/voice notes may be delivered and saved under
`_view_once/`. This is experimental: in live testing on 2026-12-18 pairing
with the Android identity was rejected with 401, so the default is
`"desktop"` and view-once media is not saved. Platform type is fixed at pairing time, so link with the Android identity
from the start. To switch an existing session, stop the daemon, delete
`auth/`, run `npm run link`, then start the daemon. Set
`companionIdentity` in `config.local.json` to switch.

## Always-on: Task Scheduler

### Quick register (PowerShell)

From the app folder:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\register-tasks.ps1
Start-ScheduledTask -TaskName WhatsAppMediaSaver-Daemon
```

This creates:

1. **WhatsAppMediaSaver-Daemon** — **At log on**, restart on failure → runs `scripts\run-daemon.cmd`
2. **WhatsAppMediaSaver-Health** — every **10 minutes** → runs `scripts\healthcheck.cmd` (`node src\index.js health`)

Keep a user session available on the always-on machine (interactive logon task). For a true Windows Service wrapper later, NSSM/WinSW is a nicety — not required for MVP.

### Manual Task Scheduler UI

1. **Task Scheduler → Create Task…**
2. **Daemon**
   - Trigger: **At log on** (your user)
   - Action: `cmd.exe /c "C:\Apps\whatsapp-media-saver\scripts\run-daemon.cmd"`
   - Settings: restart on failure; allow on battery; **no** execution time limit
3. **Health**
   - Trigger: repeat every **10 minutes** indefinitely
   - Action: `cmd.exe /c "C:\Apps\whatsapp-media-saver\scripts\healthcheck.cmd"`

## What gets saved

| Saved | Skipped |
| --- | --- |
| Incoming **image**, **video**, **document** (Excel, CAD, PDF, …), **audio**, **voice notes / PTT**, **sticker** | Text-only messages (kept only as naming/context text) |
| | Outgoing (`fromMe`) media |

### Layout

**1:1 chat**

```text
F:\Scan\whatsapp media\
  2026-11-17_14-03-22_+85291234567\
    invoice-october.pdf
    description.txt
    meta.json
```

**Group chat** (covering folder = group subject)

```text
F:\Scan\whatsapp media\
  Project-Alpha\
    2026-11-17_14-05-01_+85291234567\
      family-dinner.jpg
      description.txt
      meta.json
```

- Folder timestamp = message send time in **GMT+0800** (`Asia/Hong_Kong`), not PC local TZ.
- Folder sender = real phone (`+852…`) from `@s.whatsapp.net` / `senderPn` / `participantPn` when available; unresolved WhatsApp LID → `lid_<id>` (never `+<lidDigits>`).
- File name = **caption** (or document title), else nearest same-sender text within **15 messages or 30 minutes** (`nearestTextMaxMessages` / `nearestTextMaxMinutes`), else original `fileName` stem; sanitized; original extension kept; collisions → `name__2.ext`.
- **View-once media** is saved under `_view_once\` (same group/sender layout inside), with `flags.json` marking `viewOnce: true`.
- **Deleted-for-everyone media:** if a saved item is later revoked, its whole per-media folder is moved under `_deleted\` (view-once items become `_deleted\_view_once\...`), `flags.json` records `deletedAt`, and SQLite paths are updated. If the revoke arrives before the download finishes, the item is moved to `_deleted\` as soon as it is saved. Media deleted before it was ever downloaded cannot be recovered.
- **`description.txt`** (UTF-8, open in Explorer) lists the media **caption** plus same-sender texts in the same chat **before and after** the media: **±15 minutes** and at most **5 texts before + 5 after** (`contextMaxMinutes` / `contextMaxMessages`), chronological with GMT+0800 timestamps. **`meta.json`** stores the same data structured. Written on save; refreshed if later same-sender text arrives in the after-window. Older folders are **not** backfilled.

## State & secrets

| Path | Purpose |
| --- | --- |
| `auth\` | Baileys multi-file credentials (**secret**) |
| `data\state.sqlite` | Dedupe by message key; text cache; cursors |
| `data\heartbeat.json` | Daemon liveness for `health` |
| `config.json` / `config.local.json` | Paths & knobs (no WhatsApp passwords) |

`.gitignore` excludes `auth\`, SQLite, heartbeat, and `node_modules\`.

## Safety (MVP)

- Linked-device only — does **not** replace the phone session.
- Does **not** send messages, bulk-mark chats read, or scrape contacts beyond saving media.
- Rate-limits concurrent downloads (default 2).
- On `loggedOut`, stops reconnect storms and asks you to re-link.
- Unofficial clients carry ToS / ban risk — personal archival, low volume.

## Develop / test

```bat
npm test
```

Unit tests cover sanitize/naming, nearest-text, media context assembly, and media-type classification (no live WhatsApp).

### Project layout

```text
whatsapp-media-saver/
  src/
    index.js          # CLI entry (link | run | health | catchup)
    config.js
    session.js        # Baileys socket + download
    pipeline.js       # ingest → name → save → SQLite
    naming.js
    nearest-text.js
    media-context.js  # caption + before/after → description.txt / meta.json
    media-types.js
    sender.js
    db.js
    ...
  scripts/
    run-daemon.cmd
    healthcheck.cmd
    register-tasks.ps1
  test/
  config.json
  README.md
```

## Verify on your PC

1. `npm run link` → open Linked devices, scan the **latest** QR (or use `--phone`); if 515 appears, wait for the new QR.
2. `npm start`.
3. From another account (or a contact), send an image with a caption.
4. Confirm `F:\Scan\whatsapp media\<timestamp_+phone>\<caption>.jpg` appears.
5. Restart `npm start` — same message must **not** duplicate (SQLite dedupe).

## Copy checklist

1. Zip/copy `whatsapp-media-saver\` to the Windows PC (without `node_modules\` / `auth\` if any).
2. `npm install`
3. Ensure `F:\Scan\whatsapp media` exists (or set `SAVE_ROOT`).
4. `npm run link` → scan latest QR (or `npm run link -- --phone 852…`).
5. `npm start` or register Task Scheduler via `scripts\register-tasks.ps1`.

### Windows retry (if an older build timed out after 515)

```bat
cd C:\Apps\whatsapp-media-saver
rmdir /s /q auth
npm install
npm run link
```

Scan within seconds of each **NEW** QR. Optional pairing code:

```bat
npm run link -- --phone 85291234567
```

## Windows app (for colleagues, Windows 10/11)

An Electron GUI wraps the same daemon for colleagues who should not need a
terminal. On first open it shows a QR code to link their own WhatsApp;
settings (save folder, language 繁體中文/English, auto-start, minimise to
tray) are stored per-user under `%APPDATA%\WhatsApp Media Saver`, media
defaults to `Pictures\WhatsApp Media`, and a status bar at the bottom-right
shows connection state and today's saved count. The daemon runs as a child
process under a bundled standalone `node.exe` (not Electron-as-node, because
`better-sqlite3` is native), with auth/state in AppData via the
`WMS_AUTH_DIR` / `WMS_STATE_DB` / `WMS_HEARTBEAT` / `SAVE_ROOT` env vars.

### Colleague install guide (summary)

1. Run the `WhatsApp Media Saver Setup *.exe` installer. It is unsigned, so
   SmartScreen may warn about an unknown publisher: **More info → Run anyway**.
2. Open the app and scan the QR code with WhatsApp → Settings → Linked
   devices → Link a device.
3. Pick a save folder in Settings if the default is not wanted; optionally
   enable auto-start. Closing the window minimises to the tray and saving
   continues.
4. Known limitation: **view-once media cannot be saved** — WhatsApp withholds
   it from linked devices. Deleted-for-everyone media moves to `_deleted`;
   Channel/newsletter posts are excluded.

Windows 7 is not supported by this build (Node 20 / current Electron);
a legacy build would be a separate phase.

### Building the installer

On Windows (or via the GitHub Actions workflow
`.github/workflows/build-windows.yml`, which uploads the installer as an
artifact):

```bat
npm ci
npm test
npm run app:dist
```

`app:dist` fetches a checksum-verified standalone Node 20 `node.exe` into
`vendor/` (`scripts/fetch-node.mjs`), stages the daemon plus production
`node_modules` into `build/stage/daemon` (`scripts/stage-daemon.mjs`, shipped as
extraResources so the child `node.exe` can read real files), then runs
electron-builder to produce the NSIS installer in `dist/`. Build with
Node 20 so `better-sqlite3`'s binary matches the bundled runtime.

For local GUI development: `npm run app:start` (uses Node from PATH for the
daemon child).
