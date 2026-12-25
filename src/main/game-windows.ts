import { createHash } from 'node:crypto';
import path from 'node:path';
import { BrowserWindow, dialog, session, shell } from 'electron';
import { lockContents, lockSession, PAGES_PATH, readAddress } from './lock.js';
import { choosePort, serveGame, type RunningGame } from './serve-game.js';

/** The windows of the open games. Each has its own `bgs` and its own session. */
export class GameWindows {
  /** By folder. */
  readonly #windows = new Map<string, Promise<BrowserWindow>>();
  readonly #locked = new Set<string>();
  readonly #showList: () => void;

  constructor(showList: () => void) {
    this.#showList = showList;
  }

  /** Opens a game that the designer trusts, or shows its window. Throws a `Problem`. */
  async open(folder: string): Promise<void> {
    let opening = this.#windows.get(folder);
    if (!opening) {
      opening = this.#create(folder);
      this.#windows.set(folder, opening);
      opening.catch(() => this.#windows.delete(folder));
    }
    const window = await opening;
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
  }

  async #create(folder: string): Promise<BrowserWindow> {
    const game = await serveGame(folder, choosePort(folder));
    try {
      return await this.#show(game);
    } catch (error) {
      await game.stop();
      throw error;
    }
  }

  async #show(game: RunningGame): Promise<BrowserWindow> {
    const { origin, id, folder, name } = game;
    const key = createHash('sha256').update(folder).digest('hex').slice(0, 16);
    // The port can differ from the last time, so the rules of the session belong to the origin.
    const partition = `persist:game-${key}`;
    const own = session.fromPartition(partition);
    if (this.#locked.has(partition)) {
      own.protocol.unhandle('http');
      own.removeAllListeners('will-download');
    }
    this.#locked.add(partition);
    await lockSession(own, origin);

    const window = new BrowserWindow({
      width: 1360,
      height: 860,
      title: name,
      webPreferences: {
        session: own,
        preload: path.join(import.meta.dirname, '../preload/game.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const { webContents: contents } = window;
    lockContents(contents, origin, id);
    let isClosed = false;
    window.on('closed', () => {
      isClosed = true;
      this.#windows.delete(folder);
      void game.stop();
    });
    void game.ended.then((words) => {
      if (!isClosed) void this.#explainEnd(window, game, words);
    });

    contents.ipc.handle('show-list', () => {
      this.#showList();
    });
    contents.ipc.handle('open-website', async (event, url: unknown) => {
      if (event.senderFrame !== contents.mainFrame || typeof url !== 'string') return;
      if (URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) {
        await shell.openExternal(url);
      }
    });
    contents.ipc.handle('end-game-page', () => {
      for (const frame of contents.mainFrame.framesInSubtree) {
        if (readAddress(frame.url, origin) !== 'game') continue;
        // The frame has its own process, as it has another site than the page of the app.
        if (frame.osProcessId !== contents.mainFrame.osProcessId) process.kill(frame.osProcessId);
      }
    });
    await contents.loadURL(`${origin}${PAGES_PATH}game.html?id=${id}`);
    return window;
  }

  async #explainEnd(window: BrowserWindow, game: RunningGame, words: string): Promise<void> {
    const { response } = await dialog.showMessageBox(window, {
      type: 'error',
      message: `${game.name} has stopped`,
      detail: words === '' ? 'Its server ended without a message.' : words,
      buttons: ['Open it again', 'Close'],
    });
    if (window.isDestroyed()) return;
    window.destroy();
    if (response !== 0) return;
    try {
      await this.open(game.folder);
    } catch (error) {
      this.#showList();
      dialog.showErrorBox(
        `${game.name} cannot be opened`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}
