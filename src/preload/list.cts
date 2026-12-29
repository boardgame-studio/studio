import electron = require('electron');
import type { ListBridge } from '../shared/bridge.js' with { 'resolution-mode': 'import' };

const { contextBridge, ipcRenderer } = electron;

/** Calls `listener` with each message, and returns how to end that. */
function listen(channel: string, listener: (value: never) => void): () => void {
  const receive = (_event: unknown, value: unknown) => {
    listener(value as never);
  };
  ipcRenderer.on(channel, receive);
  return () => {
    ipcRenderer.off(channel, receive);
  };
}

const bridge: ListBridge = {
  readList: () => ipcRenderer.invoke('read-list'),
  addFolder: () => ipcRenderer.invoke('add-folder'),
  readPlace: () => ipcRenderer.invoke('read-place'),
  choosePlace: () => ipcRenderer.invoke('choose-place'),
  createGame: (name, isGuided) => ipcRenderer.invoke('create-game', name, isGuided),
  readAccount: () => ipcRenderer.invoke('read-account'),
  onAccount: (listener) => listen('account-changed', listener),
  removeFolder: (folder) => ipcRenderer.invoke('remove-folder', folder),
  openGame: (folder, trust, asItIs) => ipcRenderer.invoke('open-game', folder, trust, asItIs),
  installPackages: (folder) => ipcRenderer.invoke('install-packages', folder),
  cancelInstall: () => ipcRenderer.invoke('cancel-install'),
  onInstallProgress: (listener) => listen('install-progress', listener),
  onOpenAsked: (listener) => listen('open-asked', listener),
  onInstallAsked: (listener) => listen('install-asked', listener),
  stopGame: (folder) => ipcRenderer.invoke('stop-game', folder),
  onShown: (listener) =>
    listen('list-shown', () => {
      listener();
    }),
};
contextBridge.exposeInMainWorld('studio', bridge);
