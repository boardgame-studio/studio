import { Menu, type WebContents } from 'electron';

/**
 * The usual menu. The one of Electron would reload and examine the list of games also while a game
 * covers it, so these entries ask for the page that the designer sees.
 */
export function setMenu(getShown: () => WebContents | null): void {
  const zoom = (step: number) => () => {
    const contents = getShown();
    contents?.setZoomLevel(step === 0 ? 0 : contents.getZoomLevel() + step);
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
      { role: 'fileMenu' },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => getShown()?.reload() },
          {
            label: 'Developer Tools',
            accelerator: process.platform === 'darwin' ? 'Alt+Command+I' : 'Ctrl+Shift+I',
            click: () => getShown()?.toggleDevTools(),
          },
          { type: 'separator' },
          { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: zoom(0) },
          { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: zoom(0.5) },
          { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: zoom(-0.5) },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  );
}
