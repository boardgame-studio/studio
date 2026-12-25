import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  dialog,
  session,
  shell,
  WebContentsView,
  type BrowserWindow,
  type WebContents,
} from 'electron';
import { lockContents, lockSession, PAGES_PATH, readAddress } from './lock.js';
import { choosePort, serveGame, type RunningGame } from './serve-game.js';

/** The color of the pages, for the moments before a page has drawn itself. */
export const BACKGROUND = '#0f1115';

interface OpenGame {
  readonly game: RunningGame;
  readonly view: WebContentsView;
}

/**
 * The open games. Each has its own `bgs`, its own session and its own view, which covers the list of
 * games in the window. A game goes on when the designer returns to the list, so that a match is not
 * lost.
 */
export class GameViews {
  /** By folder. */
  readonly #games = new Map<string, Promise<OpenGame>>();
  readonly #locked = new Set<string>();
  readonly #window: BrowserWindow;
  readonly #onList: () => void;
  #shown: OpenGame | null = null;

  /** `onList` is called when the list is on top again. */
  constructor(window: BrowserWindow, onList: () => void) {
    this.#window = window;
    this.#onList = onList;
    window.on('resize', () => {
      this.#fit();
    });
    window.on('closed', () => {
      this.#shown = null;
      for (const folder of this.running) void this.stop(folder);
    });
  }

  /** The folders of the games that run. */
  get running(): string[] {
    return [...this.#games.keys()];
  }

  /** The page of the game that the designer sees, or `null` for the list. */
  get shown(): WebContents | null {
    return this.#shown?.view.webContents ?? null;
  }

  /** Shows a game that the designer trusts, and starts it when it does not run. Throws a `Problem`. */
  async open(folder: string): Promise<void> {
    let opening = this.#games.get(folder);
    if (!opening) {
      opening = this.#start(folder);
      this.#games.set(folder, opening);
      opening.catch(() => this.#games.delete(folder));
    }
    const open = await opening;
    // The designer can have closed the window or stopped the game in the meantime.
    if (this.#window.isDestroyed() || this.#games.get(folder) !== opening) return;
    this.#hide();
    this.#shown = open;
    this.#window.contentView.addChildView(open.view);
    this.#fit();
    this.#window.setTitle(`${open.game.name} - Boardgame Studio`);
    open.view.webContents.focus();
  }

  /** Ends a game and its page. */
  async stop(folder: string): Promise<void> {
    const opening = this.#games.get(folder);
    if (!opening) return;
    this.#games.delete(folder);
    const open = await opening.catch(() => null);
    if (!open) return;
    if (this.#shown === open) this.#showList();
    open.view.webContents.close();
    await open.game.stop();
  }

  #hide(): void {
    if (this.#shown) this.#window.contentView.removeChildView(this.#shown.view);
    this.#shown = null;
  }

  #showList(): void {
    this.#hide();
    this.#onList();
  }

  #fit(): void {
    const { width, height } = this.#window.getContentBounds();
    this.#shown?.view.setBounds({ x: 0, y: 0, width, height });
  }

  async #start(folder: string): Promise<OpenGame> {
    const game = await serveGame(folder, choosePort(folder));
    try {
      const view = await this.#load(game);
      void game.ended.then((words) => {
        if (this.#games.has(folder)) void this.#explainEnd(game, words);
      });
      return { game, view };
    } catch (error) {
      await game.stop();
      throw error;
    }
  }

  async #load({ origin, id, folder }: RunningGame): Promise<WebContentsView> {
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

    const view = new WebContentsView({
      webPreferences: {
        session: own,
        preload: path.join(import.meta.dirname, '../preload/game.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    view.setBackgroundColor(BACKGROUND);
    const { webContents: contents } = view;
    lockContents(contents, origin, id);
    contents.ipc.handle('show-list', () => {
      if (this.shown === contents) this.#showList();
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
    try {
      await contents.loadURL(`${origin}${PAGES_PATH}game.html?id=${id}`);
    } catch (error) {
      contents.close();
      throw error;
    }
    return view;
  }

  async #explainEnd({ name, folder }: RunningGame, words: string): Promise<void> {
    await this.stop(folder);
    if (this.#window.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(this.#window, {
      type: 'error',
      message: `${name} has stopped`,
      detail: words === '' ? 'Its server ended without a message.' : words,
      buttons: ['Open it again', 'Close'],
    });
    if (response !== 0 || this.#window.isDestroyed()) return;
    try {
      await this.open(folder);
    } catch (error) {
      dialog.showErrorBox(
        `${name} cannot be opened`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}
