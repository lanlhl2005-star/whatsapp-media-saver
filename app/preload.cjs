'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wms', {
  getState: () => ipcRenderer.invoke('get-state'),
  startLink: () => ipcRenderer.invoke('start-link'),
  startDaemon: () => ipcRenderer.invoke('start-daemon'),
  stopDaemon: () => ipcRenderer.invoke('stop-daemon'),
  chooseSaveDir: () => ipcRenderer.invoke('choose-save-dir'),
  setSetting: (key, value) => ipcRenderer.invoke('set-setting', key, value),
  unlink: () => ipcRenderer.invoke('unlink'),
  openSaveDir: () => ipcRenderer.invoke('open-save-dir'),
  onStatus: (cb) => ipcRenderer.on('status', (_e, payload) => cb(payload)),
  onLog: (cb) => ipcRenderer.on('log', (_e, entry) => cb(entry)),
  onQr: (cb) => ipcRenderer.on('qr', (_e, dataUrl) => cb(dataUrl)),
  galleryList: (refresh) => ipcRenderer.invoke('gallery-list', refresh),
  galleryThumb: (id) => ipcRenderer.invoke('gallery-thumb', id),
  galleryFileUrl: (id) => ipcRenderer.invoke('gallery-file-url', id),
  gallerySetTags: (id, tags) => ipcRenderer.invoke('gallery-set-tags', id, tags),
  galleryShowInFolder: (id) => ipcRenderer.invoke('gallery-show-in-folder', id),
  galleryOpenExternal: (id) => ipcRenderer.invoke('gallery-open-external', id),
  galleryCopyImage: (id) => ipcRenderer.invoke('gallery-copy-image', id),
});
