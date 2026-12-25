import path from 'node:path';
import { BrowserWindow, dialog, session, type IpcMainInvokeEvent } from 'electron';
import { type Library, Problem } from '@boardgame-studio/studio-project';
import type { Answer, ListAnswer, OpenAnswer } from '../shared/bridge.js';
import type { GameWindows } from './game-windows.js';
import { answerWithPage } from './pages.js';
import { readList } from './read-list.js';
import type { TrustedFolders } from './trust.js';

/** The address of the pages of the app that belong to no game. */
export const APP_SCHEME = 'studio';
const ORIGIN = `${APP_SCHEME}://app`;

/** The session of the list. It loads the pages of the app, and nothing else. */
export function prepareListSession(): void {
  const { defaultSession } = session;
  defaultSession.protocol.handle(APP_SCHEME, ({ url }) => answerWithPage(new URL(url).pathname));
  defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => {
    answer(false);
  });
  defaultSession.webRequest.onBeforeRequest(({ url }, answer) => {
    answer({ cancel: !new RegExp(`^(?:${APP_SCHEME}|data|devtools):`).test(url) });
  });
}

/** Opens the window with the list of games. */
export function createListWindow(
  library: Library,
  trusted: TrustedFolders,
  games: GameWindows,
): BrowserWindow {
  const window = new BrowserWindow({
    width: 860,
    height: 760,
    title: 'Boardgame Studio',
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/list.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const { webContents: contents } = window;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  /** Answers with the text of a problem. An error would arrive without its own words. */
  const handle = <A extends OpenAnswer | ListAnswer>(
    channel: string,
    action: (event: IpcMainInvokeEvent, ...values: unknown[]) => A | Promise<A>,
  ) => {
    contents.ipc.handle(channel, async (event, ...values: unknown[]) => {
      try {
        return await action(event, ...values);
      } catch (error) {
        if (!(error instanceof Problem)) console.error(error);
        return { ok: false, problem: error instanceof Error ? error.message : String(error) };
      }
    });
  };

  handle('read-list', (): ListAnswer => ({ ok: true, folders: readList(library) }));
  handle('add-folder', async (): Promise<Answer> => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Add a game, or a folder with several games',
      buttonLabel: 'Add',
      properties: ['openDirectory'],
    });
    const [folder] = filePaths;
    if (folder !== undefined) library.add(folder);
    return { ok: true };
  });
  handle('remove-folder', (_event, folder): Answer => {
    if (typeof folder === 'string') library.remove(folder);
    return { ok: true };
  });
  handle('open-game', async (_event, folder, trust): Promise<OpenAnswer> => {
    const isListed = readList(library).some((entry) =>
      entry.games.some((game) => game.folder === folder),
    );
    if (typeof folder !== 'string' || !isListed) {
      throw new Problem('This game is no longer in the list.');
    }
    if (trust === true) trusted.add(folder);
    if (!trusted.has(folder)) return { ok: false, asksTrust: true };
    await games.open(folder);
    return { ok: true };
  });
  void contents.loadURL(`${ORIGIN}/list.html`);
  return window;
}
