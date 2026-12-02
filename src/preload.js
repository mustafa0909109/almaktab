const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('office', {
  act: (name, payload) => ipcRenderer.invoke('act', name, payload),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s))
});
