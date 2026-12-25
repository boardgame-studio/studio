import electron = require('electron');
import type { ListBridge } from '../shared/bridge.js' with { 'resolution-mode': 'import' };

const { contextBridge, ipcRenderer } = electron;

const bridge: ListBridge = {
  readList: () => ipcRenderer.invoke('read-list'),
  addFolder: () => ipcRenderer.invoke('add-folder'),
  removeFolder: (folder) => ipcRenderer.invoke('remove-folder', folder),
  openGame: (folder, trust) => ipcRenderer.invoke('open-game', folder, trust),
};
contextBridge.exposeInMainWorld('studio', bridge);
