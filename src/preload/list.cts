import electron = require('electron');
import type { ListBridge } from '../shared/bridge.js' with { 'resolution-mode': 'import' };

const { contextBridge, ipcRenderer } = electron;

const bridge: ListBridge = {
  readList: () => ipcRenderer.invoke('read-list'),
  addFolder: () => ipcRenderer.invoke('add-folder'),
  removeFolder: (folder) => ipcRenderer.invoke('remove-folder', folder),
  openGame: (folder, trust) => ipcRenderer.invoke('open-game', folder, trust),
  stopGame: (folder) => ipcRenderer.invoke('stop-game', folder),
  readSettings: () => ipcRenderer.invoke('read-settings'),
  changeSettings: (change) => ipcRenderer.invoke('change-settings', change),
  setKey: (name, key) => ipcRenderer.invoke('set-key', name, key),
  removeKey: (name) => ipcRenderer.invoke('remove-key', name),
  openWebsite: (url) => ipcRenderer.invoke('open-website', url),
  onShown: (listener) => {
    const listen = () => {
      listener();
    };
    ipcRenderer.on('list-shown', listen);
    return () => {
      ipcRenderer.off('list-shown', listen);
    };
  },
};
contextBridge.exposeInMainWorld('studio', bridge);
