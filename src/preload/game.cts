import electron = require('electron');
import type { GameBridge } from '../shared/bridge.js' with { 'resolution-mode': 'import' };
import type { WorkBridge } from '../shared/work.js' with { 'resolution-mode': 'import' };

const { contextBridge, ipcRenderer } = electron;

/** Calls `listener` with each message, and returns how to end that. */
function listen(name: 'onTask' | 'onAgent', listener: (value: never) => void): () => void {
  const receive = (_event: unknown, value: unknown) => {
    listener(value as never);
  };
  ipcRenderer.on(`work:${name}`, receive);
  return () => {
    ipcRenderer.off(`work:${name}`, receive);
  };
}

const work: WorkBridge = {
  listFiles: () => ipcRenderer.invoke('work:listFiles'),
  readFile: (path) => ipcRenderer.invoke('work:readFile', path),
  writeFile: (path, text, hash) => ipcRenderer.invoke('work:writeFile', path, text, hash),
  copyFile: (from, to) => ipcRenderer.invoke('work:copyFile', from, to),
  removeFile: (path) => ipcRenderer.invoke('work:removeFile', path),
  readTypes: () => ipcRenderer.invoke('work:readTypes'),
  openEditor: (editor, path) => ipcRenderer.invoke('work:openEditor', editor, path),
  setUnsaved: (count) => ipcRenderer.invoke('work:setUnsaved', count),
  showBuild: (version) => ipcRenderer.invoke('work:showBuild', version),
  removeVersion: (version) => ipcRenderer.invoke('work:removeVersion', version),
  readUploads: () => ipcRenderer.invoke('work:readUploads'),
  readReports: (chosen) => ipcRenderer.invoke('work:readReports', chosen),
  readTask: () => ipcRenderer.invoke('work:readTask'),
  startTask: (request) => ipcRenderer.invoke('work:startTask', request),
  cancelTask: () => ipcRenderer.invoke('work:cancelTask'),
  readAgent: () => ipcRenderer.invoke('work:readAgent'),
  sendToAgent: (text, files) => ipcRenderer.invoke('work:sendToAgent', text, files),
  startGuideStep: () => ipcRenderer.invoke('work:startGuideStep'),
  setGuideStep: (step) => ipcRenderer.invoke('work:setGuideStep', step),
  writeDesign: (text) => ipcRenderer.invoke('work:writeDesign', text),
  answerQuestions: (answers) => ipcRenderer.invoke('work:answerQuestions', answers),
  stopAgent: () => ipcRenderer.invoke('work:stopAgent'),
  answerAgent: (isAllowed, always) => ipcRenderer.invoke('work:answerAgent', isAllowed, always),
  acceptChanges: () => ipcRenderer.invoke('work:acceptChanges'),
  discardChanges: () => ipcRenderer.invoke('work:discardChanges'),
  undoChanges: (id) => ipcRenderer.invoke('work:undoChanges', id),
  resetAgent: () => ipcRenderer.invoke('work:resetAgent'),
  listConversations: () => ipcRenderer.invoke('work:listConversations'),
  openConversation: (id) => ipcRenderer.invoke('work:openConversation', id),
  removeConversation: (id) => ipcRenderer.invoke('work:removeConversation', id),
  onTask: (listener) => listen('onTask', listener),
  onAgent: (listener) => listen('onAgent', listener),
  readClaudeCode: () => ipcRenderer.invoke('work:readClaudeCode'),
  openClaudeCode: (request, withCopy) =>
    ipcRenderer.invoke('work:openClaudeCode', request, withCopy),
  showGameCopy: () => ipcRenderer.invoke('work:showGameCopy'),
};

const bridge: GameBridge = {
  work,
  readPackages: () => ipcRenderer.invoke('read-packages'),
  installPackages: () => ipcRenderer.invoke('install-packages'),
  readGames: () => ipcRenderer.invoke('read-games'),
  openOther: (folder, page) => ipcRenderer.invoke('open-other', folder, page),
  onPageAsked: (listener) => {
    const receive = (_event: unknown, page: unknown) => {
      listener(page as never);
    };
    ipcRenderer.on('page-asked', receive);
    return () => {
      ipcRenderer.off('page-asked', receive);
    };
  },
  readMenu: () => ipcRenderer.invoke('read-menu'),
  writeMenu: (choice) => ipcRenderer.invoke('write-menu', choice),
  showList: () => ipcRenderer.invoke('show-list'),
  readSettings: () => ipcRenderer.invoke('read-settings'),
  changeSettings: (change) => ipcRenderer.invoke('change-settings', change),
  setKey: (name, key) => ipcRenderer.invoke('set-key', name, key),
  removeKey: (name) => ipcRenderer.invoke('remove-key', name),
  moveKey: (name) => ipcRenderer.invoke('move-key', name),
  readAccount: () => ipcRenderer.invoke('read-account'),
  refreshAccount: () => ipcRenderer.invoke('refresh-account'),
  onAccount: (listener) => {
    const receive = (_event: unknown, info: unknown) => {
      listener(info as never);
    };
    ipcRenderer.on('account-changed', receive);
    return () => {
      ipcRenderer.off('account-changed', receive);
    };
  },
  onCommand: (listener) => {
    const receive = (_event: unknown, id: unknown) => {
      listener(id as never);
    };
    ipcRenderer.on('command', receive);
    return () => {
      ipcRenderer.off('command', receive);
    };
  },
  onCommandKey: (listener) => {
    const receive = (_event: unknown, isHeld: unknown) => {
      listener(isHeld as never);
    };
    ipcRenderer.on('command-key', receive);
    return () => {
      ipcRenderer.off('command-key', receive);
    };
  },
  setAi: (wantsAi) => ipcRenderer.invoke('set-ai', wantsAi),
  chooseAi: (source) => ipcRenderer.invoke('choose-ai', source),
  readBalance: () => ipcRenderer.invoke('read-balance'),
  signIn: () => ipcRenderer.invoke('sign-in'),
  cancelSignIn: () => ipcRenderer.invoke('cancel-sign-in'),
  signOut: () => ipcRenderer.invoke('sign-out'),
  readSound: () => ipcRenderer.invoke('read-sound'),
  writeSound: (choice) => ipcRenderer.invoke('write-sound', choice),
  openWebsite: (url) => ipcRenderer.invoke('open-website', url),
  endGamePage: () => ipcRenderer.invoke('end-game-page'),
};
contextBridge.exposeInMainWorld('studio', bridge);
