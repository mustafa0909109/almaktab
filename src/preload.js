const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('office', {
  act: (name, payload) => ipcRenderer.invoke('act', name, payload),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  onUi: (cb) => ipcRenderer.on('ui', (_e, m) => cb(m)),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } }
});
