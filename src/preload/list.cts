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
  // The same as in `game.cts`: a preload script in the sandbox can import nothing.
  readSettings: () => ipcRenderer.invoke('read-settings'),
  changeSettings: (change) => ipcRenderer.invoke('change-settings', change),
  setKey: (name, key) => ipcRenderer.invoke('set-key', name, key),
  removeKey: (name) => ipcRenderer.invoke('remove-key', name),
  moveKey: (name) => ipcRenderer.invoke('move-key', name),
  readAccount: () => ipcRenderer.invoke('read-account'),
  refreshAccount: () => ipcRenderer.invoke('refresh-account'),
  onAccount: (listener) => listen('account-changed', listener),
  onCommand: (listener) => listen('command', listener),
  onCommandKey: (listener) => listen('command-key', listener),
  setAi: (wantsAi) => ipcRenderer.invoke('set-ai', wantsAi),
  chooseAi: (source) => ipcRenderer.invoke('choose-ai', source),
  readBalance: () => ipcRenderer.invoke('read-balance'),
  signIn: () => ipcRenderer.invoke('sign-in'),
  cancelSignIn: () => ipcRenderer.invoke('cancel-sign-in'),
  signOut: () => ipcRenderer.invoke('sign-out'),
  openWebsite: (url) => ipcRenderer.invoke('open-website', url),
  readList: () => ipcRenderer.invoke('read-list'),
  addFolder: () => ipcRenderer.invoke('add-folder'),
  readPlace: () => ipcRenderer.invoke('read-place'),
  choosePlace: () => ipcRenderer.invoke('choose-place'),
  createGame: (name, isGuided) => ipcRenderer.invoke('create-game', name, isGuided),
  removeFolder: (folder) => ipcRenderer.invoke('remove-folder', folder),
  trashGame: (folder) => ipcRenderer.invoke('trash-game', folder),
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
