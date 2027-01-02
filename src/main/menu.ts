import { Menu, shell, type MenuItemConstructorOptions, type WebContents } from 'electron';
import { DOCS } from '../shared/docs.js';
import { commandOf, SHORTCUTS, shortcutOf, type Command } from '../shared/shortcuts.js';

/**
 * Finds the shortcuts in the keys that are pressed on a page. The menu alone is not enough: the code
 * editor and a game get a key first, and can keep it.
 * The page also hears when the command key is held alone, to show the keys that go with it.
 */
export function listenForShortcuts(contents: WebContents): void {
  let isHeld = false;
  const hold = (next: boolean) => {
    if (next === isHeld || contents.isDestroyed()) return;
    isHeld = next;
    contents.send('command-key', isHeld);
  };
  const commandKey = process.platform === 'darwin' ? 'Meta' : 'Control';
  // The key goes up in another window, and nobody hears it here.
  contents.on('blur', () => {
    hold(false);
  });
  contents.on('before-input-event', (event, input) => {
    if (input.key === commandKey) hold(input.type === 'keyDown');
    // Such as for ⌘C, which needs no help. Shift is a part of some shortcuts.
    else if (input.type === 'keyDown' && input.key !== 'Shift') hold(false);
    if (input.type !== 'keyDown') return;
    const id = commandOf(input, process.platform === 'darwin');
    if (id === null) return;
    event.preventDefault();
    // A key that is held down would close all tabs.
    if (!input.isAutoRepeat) contents.send('command', id);
  });
}

/**
 * The menu of the app. The one of Electron would reload and examine the list of games also while a
 * game covers it, so these entries ask for the page that the designer sees. The page does what a
 * shortcut says: see `shared/shortcuts.ts`.
 */
export function setMenu(getShown: () => WebContents | null): void {
  const isMac = process.platform === 'darwin';
  const zoom = (step: number) => () => {
    const contents = getShown();
    contents?.setZoomLevel(step === 0 ? 0 : contents.getZoomLevel() + step);
  };
  const item = (id: Command, more: MenuItemConstructorOptions = {}): MenuItemConstructorOptions => {
    const { title, keys } = shortcutOf(id);
    return {
      id,
      label: title,
      accelerator: keys,
      click: () => getShown()?.send('command', id),
      ...more,
    };
  };
  const line: MenuItemConstructorOptions = { type: 'separator' };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac
        ? [
            {
              role: 'appMenu' as const,
              submenu: [
                { role: 'about' as const },
                line,
                item('studio-settings', { label: 'Settings…' }),
                line,
                { role: 'services' as const },
                line,
                { role: 'hide' as const },
                { role: 'hideOthers' as const },
                { role: 'unhide' as const },
                line,
                { role: 'quit' as const },
              ],
            },
          ]
        : []),
      {
        label: 'File',
        submenu: [
          item('new-project'),
          item('save'),
          line,
          // The usual keys for a window belong to a tab here, so that nobody loses the Studio with them.
          item('close-tab'),
          { role: 'close', label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W' },
          ...(isMac
            ? []
            : [
                line,
                item('studio-settings', { label: 'Settings…' }),
                line,
                { role: 'quit' as const },
              ]),
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          item('fold-menu'),
          line,
          { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => getShown()?.reload() },
          {
            label: 'Developer Tools',
            accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I',
            click: () => getShown()?.toggleDevTools(),
          },
          line,
          { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: zoom(0) },
          { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: zoom(0.5) },
          { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: zoom(-0.5) },
          line,
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Go',
        submenu: [
          ...SHORTCUTS.filter(({ group }) => group === 'Pages of a game').map(({ id }) => item(id)),
          line,
          item('choose-project'),
          item('projects'),
          line,
          item('next-tab'),
          item('previous-tab'),
        ],
      },
      {
        label: 'Window',
        role: 'window',
        submenu: [
          { role: 'minimize' },
          { role: 'zoom' },
          ...(isMac ? [line, { role: 'front' as const }] : []),
        ],
      },
      {
        label: 'Help',
        role: 'help',
        submenu: [
          { id: 'docs', label: 'Documentation', click: () => void shell.openExternal(DOCS) },
          line,
          item('shortcuts'),
        ],
      },
    ]),
  );
}
