import { app, protocol } from 'electron';
import { Library, SettingsStore } from '@boardgame-studio/studio-project';
import { systemEncryption } from './encryption.js';
import { Keys } from './keys.js';
import { APP_SCHEME, MainWindow, prepareListSession } from './main-window.js';
import { setMenu } from './menu.js';
import { TrustedFolders } from './trust.js';

app.setName('Boardgame Studio');
// Tests use a folder of their own. The names of players, the trusted folders and the keys are there.
const home = process.env.STUDIO_APP_HOME;
if (home !== undefined) app.setPath('userData', home);

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true } },
]);

if (app.requestSingleInstanceLock()) {
  // A window without a reference disappears, so this keeps it.
  let main: MainWindow | null = null;
  const library = new Library();
  const trusted = new TrustedFolders(app.getPath('userData'));
  const settings = new SettingsStore();
  const keys = new Keys(app.getPath('userData'), settings, systemEncryption);

  const show = () => {
    if (main === null || main.window.isDestroyed()) {
      main = new MainWindow(library, trusted, settings, keys);
    }
    const { window } = main;
    if (window.isMinimized()) window.restore();
    window.show();
  };

  app.on('second-instance', show);
  app.on('activate', show);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  // Electron is ready only after this file has ended, so an `await` here would never return.
  void app.whenReady().then(() => {
    prepareListSession();
    setMenu(() => (main === null || main.window.isDestroyed() ? null : main.shownContents));
    show();
  });
} else {
  app.quit();
}
