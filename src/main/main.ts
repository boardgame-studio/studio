import { app, protocol, type BrowserWindow } from 'electron';
import { Library } from '@boardgame-studio/studio-project';
import { GameWindows } from './game-windows.js';
import { APP_SCHEME, createListWindow, prepareListSession } from './list-window.js';
import { TrustedFolders } from './trust.js';

app.setName('Boardgame Studio');
// Tests use a folder of their own. The names of players and the trusted folders are there.
const home = process.env.STUDIO_APP_HOME;
if (home !== undefined) app.setPath('userData', home);

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true } },
]);

if (app.requestSingleInstanceLock()) {
  // A window without a reference disappears, so this keeps it.
  let list: BrowserWindow | null = null;
  const library = new Library();
  const trusted = new TrustedFolders(app.getPath('userData'));
  const games = new GameWindows(showList);

  function showList(): void {
    if (list === null || list.isDestroyed()) list = createListWindow(library, trusted, games);
    if (list.isMinimized()) list.restore();
    list.show();
  }

  app.on('second-instance', showList);
  app.on('activate', showList);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  // Electron is ready only after this file has ended, so an `await` here would never return.
  void app.whenReady().then(() => {
    prepareListSession();
    showList();
  });
} else {
  app.quit();
}
