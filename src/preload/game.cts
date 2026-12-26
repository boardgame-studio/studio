import electron = require('electron');
import type { GameBridge } from '../shared/bridge.js' with { 'resolution-mode': 'import' };

const { contextBridge, ipcRenderer } = electron;

const bridge: GameBridge = {
  showList: () => ipcRenderer.invoke('show-list'),
  readSettings: () => ipcRenderer.invoke('read-settings'),
  changeSettings: (change) => ipcRenderer.invoke('change-settings', change),
  setKey: (name, key) => ipcRenderer.invoke('set-key', name, key),
  removeKey: (name) => ipcRenderer.invoke('remove-key', name),
  openWebsite: (url) => ipcRenderer.invoke('open-website', url),
  endGamePage: () => ipcRenderer.invoke('end-game-page'),
};
contextBridge.exposeInMainWorld('studio', bridge);
