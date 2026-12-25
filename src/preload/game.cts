import electron = require('electron');
import type { GameBridge } from '../shared/bridge.js' with { 'resolution-mode': 'import' };

const { contextBridge, ipcRenderer } = electron;

const bridge: GameBridge = {
  showList: () => ipcRenderer.invoke('show-list'),
  openWebsite: (url) => ipcRenderer.invoke('open-website', url),
  endGamePage: () => ipcRenderer.invoke('end-game-page'),
};
contextBridge.exposeInMainWorld('studio', bridge);
