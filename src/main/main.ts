import { app, protocol, shell } from 'electron';
import { Library, SettingsStore } from '@boardgame-studio/studio-project';
import { isInBackground, prepareBackground } from './background.js';
import { systemEncryption } from './encryption.js';
import { Keys } from './keys.js';
import { APP_SCHEME, MainWindow, prepareListSession } from './main-window.js';
import { setMenu } from './menu.js';
import { ICON } from './pages.js';
import { Account } from './platform/account.js';
import { SignIn } from './platform/sign-in.js';
import { removeAllTemporary, removeLeftovers } from './temporary.js';
import { TrustedFolders } from './trust.js';

/** How long the app waits for its games before it quits, in milliseconds. */
const LONGEST_END = 5000;

app.setName('Boardgame Studio');
// Tests use a folder of their own. The names of players, the trusted folders and the keys are there.
const home = process.env.STUDIO_APP_HOME;
if (home !== undefined) app.setPath('userData', home);

prepareBackground();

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
  const signIn = new SignIn(app.getPath('userData'), settings, systemEncryption, (url) =>
    shell.openExternal(url),
  );

  const account = new Account(app.getPath('userData'), signIn);

  const show = () => {
    if (main === null || main.window.isDestroyed()) {
      main = new MainWindow(library, trusted, settings, keys, account);
    }
    const { window } = main;
    if (window.isMinimized()) window.restore();
    if (!isInBackground) window.show();
  };

  app.on('second-instance', show);
  app.on('activate', show);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  let hasEnded = false;
  app.on('will-quit', (event) => {
    if (hasEnded) return;
    event.preventDefault();
    const tooLong = new Promise((resolve) => setTimeout(resolve, LONGEST_END));
    void Promise.race([main?.ended, tooLong])
      .then(removeAllTemporary)
      .finally(() => {
        hasEnded = true;
        // Electron ignores it while it still handles this event.
        setImmediate(() => {
          app.quit();
        });
      });
  });
  removeLeftovers().catch(console.error);
  // Electron is ready only after this file has ended, so an `await` here would never return.
  void app.whenReady().then(() => {
    prepareListSession();
    // Until the app is packaged, macOS would show the icon of Electron.
    if (!app.isPackaged) app.dock?.setIcon(ICON);
    setMenu(() => (main === null || main.window.isDestroyed() ? null : main.shownContents));
    show();
    // The plan can be another one. Without internet, the last one holds.
    signIn.refresh().catch(() => undefined);
  });
} else {
  app.quit();
}
