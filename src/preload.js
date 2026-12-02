const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('office', {
  act: (name, payload) => ipcRenderer.invoke('act', name, payload),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } }
});
