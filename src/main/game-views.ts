import { createHash } from 'node:crypto';
import path from 'node:path';
import { dialog, session, WebContentsView, type BrowserWindow, type WebContents } from 'electron';
import type { SettingsStore } from '@boardgame-studio/studio-project';
import type { GameEntry } from '@boardgame-studio/studio-protocol';
import type { ListedGames } from '../shared/bridge.js';
import { nameOfGame } from '../shared/name-of-game.js';
import { isInBackground } from './background.js';
import { listenForShortcuts } from './menu.js';
import { readCover } from './covers.js';
import type { Keys } from './keys.js';
import type { Account } from './platform/account.js';
import { lockContents, lockSession, PAGES_PATH, readAddress } from './lock.js';
import type { MenuFile } from './menu-file.js';
import { listPackages } from './packages.js';
import { answerProfile } from './profile.js';
import { answer } from './reply.js';
import { choosePort, serveGame, type RunningGame } from './serve-game.js';
import type { SoundFile } from './sound-file.js';
import { answerWork, type Work } from './work.js';

/** The color of the pages, for the moments before a page has drawn itself. */
export const BACKGROUND = '#131416';

interface OpenGame {
  readonly game: RunningGame;
  readonly view: WebContentsView;
  readonly work: Work;
}

/**
 * The open games. Each has its own `bgs`, its own session and its own view, which covers the list of
 * games in the window. A game goes on when the designer returns to the list, so that a match is not
 * lost.
 */
export class GameViews {
  /** By folder. */
  readonly #games = new Map<string, Promise<OpenGame>>();
  readonly #window: BrowserWindow;
  readonly #settings: SettingsStore;
  readonly #keys: Keys;
  readonly #account: Account;
  readonly #sound: SoundFile;
  readonly #menu: MenuFile;
  readonly #onList: () => void;
  readonly #onInstall: (folder: string) => void;
  readonly #onOther: (folder: string) => Promise<void>;
  readonly #readGames: () => readonly GameEntry[];
  /** The page that a game should show when it opens, by folder. */
  readonly #pages = new Map<string, string>();
  /** Those that have started, by folder. */
  readonly #open = new Map<string, OpenGame>();
  #shown: OpenGame | null = null;
  #ended: Promise<unknown> = Promise.resolve();

  /**
   * `onList` is called when the list is on top again, and `onInstall` when a game has ended to get its
   * packages. `onOther` is called when the designer chooses another game in the menu of one.
   */
  constructor(
    window: BrowserWindow,
    settings: SettingsStore,
    keys: Keys,
    account: Account,
    sound: SoundFile,
    menu: MenuFile,
    {
      onList,
      onInstall,
      onOther,
      readGames,
    }: {
      readonly onList: () => void;
      readonly onInstall: (folder: string) => void;
      readonly onOther: (folder: string) => Promise<void>;
      readonly readGames: () => readonly GameEntry[];
    },
  ) {
    this.#window = window;
    this.#settings = settings;
    this.#keys = keys;
    this.#account = account;
    this.#sound = sound;
    this.#menu = menu;
    this.#onList = onList;
    this.#onInstall = onInstall;
    this.#onOther = onOther;
    this.#readGames = readGames;
    window.on('resize', () => {
      this.#fit();
    });
    window.on('close', (event) => {
      const unsaved = this.running.filter((folder) => this.#countUnsaved(folder) > 0);
      if (unsaved.some((folder) => !this.#mayLose(folder))) event.preventDefault();
    });
    window.on('closed', () => {
      this.#shown = null;
      this.#ended = Promise.allSettled(this.running.map((folder) => this.stop(folder)));
    });
  }

  /** Resolves when every game has ended, after the window was closed. */
  get ended(): Promise<unknown> {
    return this.#ended;
  }

  /** The folders of the games that run. */
  get running(): string[] {
    return [...this.#games.keys()];
  }

  /** The page of the game that the designer sees, or `null` for the list. */
  get shown(): WebContents | null {
    return this.#shown?.view.webContents ?? null;
  }

  /** Shows a game, and starts it when it does not run. Throws a `Problem`. */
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
    const page = this.#takePage(folder);
    if (page !== null) open.view.webContents.send('page-asked', page);
    open.view.webContents.focus();
  }

  #takePage(folder: string): string | null {
    const page = this.#pages.get(folder) ?? null;
    this.#pages.delete(folder);
    return page;
  }

  /** Ends a game and its page, unless the designer wants to keep changes that are not saved. */
  async askAndStop(folder: string): Promise<void> {
    if (this.#countUnsaved(folder) === 0 || this.#mayLose(folder)) await this.stop(folder);
  }

  #countUnsaved(folder: string): number {
    return this.#open.get(folder)?.work.unsaved ?? 0;
  }

  /** Asks whether the changes in the editor of a game may be lost. */
  #mayLose(folder: string): boolean {
    const count = this.#countUnsaved(folder);
    const name = this.#open.get(folder)?.game.name ?? folder;
    const files = count === 1 ? '1 file has' : `${count} files have`;
    return (
      dialog.showMessageBoxSync(this.#window, {
        type: 'warning',
        message: `Close ${name} without saving?`,
        detail: `${files} changes in the editor that are not saved. They are lost when you close it.`,
        buttons: ['Keep it open', 'Close without saving'],
        defaultId: 0,
        cancelId: 0,
      }) === 1
    );
  }

  /** Ends a game and its page. */
  async stop(folder: string): Promise<void> {
    const opening = this.#games.get(folder);
    if (!opening) return;
    this.#games.delete(folder);
    const open = await opening.catch(() => null);
    this.#open.delete(folder);
    if (!open) return;
    if (this.#shown === open) this.#showList();
    open.view.webContents.close();
    await Promise.all([open.game.stop(), open.work.stop()]);
  }

  #hide(): void {
    if (this.#shown) this.#window.contentView.removeChildView(this.#shown.view);
    this.#shown = null;
  }

  /** Shows the list, when a game is above it. */
  leave(): void {
    if (this.#shown) this.#showList();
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
      const { view, work } = await this.#load(game);
      void game.ended.then((words) => {
        if (this.#games.has(folder)) void this.#explainEnd(game, words);
      });
      const open = { game, view, work };
      this.#open.set(folder, open);
      return open;
    } catch (error) {
      await game.stop();
      throw error;
    }
  }

  async #load(game: RunningGame): Promise<Omit<OpenGame, 'game'>> {
    const { origin, id, folder } = game;
    const key = createHash('sha256').update(folder).digest('hex').slice(0, 16);
    // The port can differ from the last time, so the rules of the session belong to the origin.
    const partition = `persist:game-${key}`;
    const own = session.fromPartition(partition);
    // The session is still there after the window was closed and opened again.
    if (own.protocol.isProtocolHandled('http')) own.protocol.unhandle('http');
    own.removeAllListeners('will-download');
    await lockSession(own, origin);

    const view = new WebContentsView({
      webPreferences: {
        session: own,
        preload: path.join(import.meta.dirname, '../preload/game.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        // A test asks for the full screen too, and must not take that of the designer.
        disableHtmlFullscreenWindowResize: isInBackground,
      },
    });
    view.setBackgroundColor(BACKGROUND);
    const { webContents: contents } = view;
    lockContents(contents, origin, id);
    contents.ipc.handle('show-list', () => {
      if (this.shown === contents) this.#showList();
    });
    answer(contents, 'read-games', async (): Promise<ListedGames> => {
      const others = this.#readGames().filter(
        (other) => other.folder !== folder && other.problem === null,
      );
      return {
        name: game.name,
        cover: await readCover(folder),
        others: await Promise.all(
          others.map(async (other) => ({
            folder: other.folder,
            name: nameOfGame(other),
            cover: await readCover(other.folder),
          })),
        ),
      };
    });
    answer(contents, 'open-other', async (other, page) => {
      if (typeof other !== 'string') return null;
      if (typeof page === 'string') this.#pages.set(other, page);
      await this.#onOther(other);
      return null;
    });
    answer(contents, 'read-packages', () => listPackages(folder));
    answer(contents, 'install-packages', async () => {
      await this.askAndStop(folder);
      if (!this.#games.has(folder)) this.#onInstall(folder);
      return null;
    });
    answer(contents, 'read-sound', () => this.#sound.read());
    answer(contents, 'write-sound', async (choice) => {
      await this.#sound.write(choice);
      return null;
    });
    answer(contents, 'read-menu', () => this.#menu.read());
    answer(contents, 'write-menu', async (choice) => {
      await this.#menu.write(choice);
      return null;
    });
    answerProfile(contents, this.#settings, this.#keys, this.#account);
    listenForShortcuts(contents);
    const work = answerWork(contents, folder, this.#settings, this.#keys, this.#account);
    // A reload from the menu. The page asks to stay while it has changes that are not saved.
    contents.on('will-prevent-unload', (event) => {
      const choice = dialog.showMessageBoxSync(this.#window, {
        type: 'warning',
        message: 'Reload without saving?',
        detail: 'The changes in the editor that are not saved are lost.',
        buttons: ['Stay', 'Reload without saving'],
        defaultId: 0,
        cancelId: 0,
      });
      if (choice === 1) event.preventDefault();
    });
    contents.ipc.handle('end-game-page', () => {
      for (const frame of contents.mainFrame.framesInSubtree) {
        if (readAddress(frame.url, origin) !== 'game') continue;
        // The frame has its own process, as it has another site than the page of the app.
        if (frame.osProcessId !== contents.mainFrame.osProcessId) process.kill(frame.osProcessId);
      }
    });
    try {
      const page = this.#takePage(folder);
      const query = new URLSearchParams({ id, ...(page !== null && { page }) });
      await contents.loadURL(`${origin}${PAGES_PATH}game.html?${query.toString()}`);
    } catch (error) {
      contents.close();
      await work.stop();
      throw error;
    }
    return { view, work };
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
