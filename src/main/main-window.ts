import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  session,
  shell,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron';
import { type Library, Problem, type SettingsStore } from '@boardgame-studio/studio-project';
import type {
  Answer,
  CreateAnswer,
  ListAnswer,
  OpenAnswer,
  PlaceAnswer,
} from '../shared/bridge.js';
import { isInBackground } from './background.js';
import { listenForShortcuts } from './menu.js';
import { writeGuide } from './agent/guide.js';
import { createGame, GamesPlace } from './create-game.js';
import { BACKGROUND, GameViews } from './game-views.js';
import type { Keys } from './keys.js';
import type { Account } from './platform/account.js';
import { MenuFile } from './menu-file.js';
import { checkPackages, installPackages } from './packages.js';
import { answerWithPage, ICON } from './pages.js';
import { answerProfile } from './profile.js';
import { readCover } from './covers.js';
import { readList } from './read-list.js';
import { findRoot } from './repository.js';
import { findSandboxProblem } from './sandbox.js';
import { SoundFile } from './sound-file.js';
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

const TITLE = 'Boardgame Studio';

/** The one window of the app: the list of games, and the open game above it. */
export class MainWindow {
  readonly window: BrowserWindow;
  readonly #library: Library;
  readonly #trusted: TrustedFolders;
  readonly #account: Account;
  readonly #games: GameViews;
  readonly #place = new GamesPlace(app.getPath('userData'));
  /** Cancels the installation that runs, or `null`. */
  #installing: AbortController | null = null;

  constructor(
    library: Library,
    trusted: TrustedFolders,
    settings: SettingsStore,
    keys: Keys,
    account: Account,
  ) {
    this.#library = library;
    this.#trusted = trusted;
    this.#account = account;
    this.window = new BrowserWindow({
      width: 1360,
      height: 860,
      minWidth: 640,
      minHeight: 480,
      title: TITLE,
      icon: ICON,
      backgroundColor: BACKGROUND,
      show: !isInBackground,
      webPreferences: {
        preload: path.join(import.meta.dirname, '../preload/list.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const { webContents: contents } = this.window;
    this.#games = new GameViews(
      this.window,
      settings,
      keys,
      account,
      new SoundFile(app.getPath('userData')),
      new MenuFile(app.getPath('userData')),
      {
        onList: () => {
          this.#showList();
        },
        onInstall: (folder) => {
          contents.send('install-asked', folder);
        },
        onOther: async (listed) => {
          const folder = this.#readFolder(listed);
          if (this.#games.running.includes(folder)) await this.#games.open(folder);
          else {
            // The list may have to ask about trust or packages first.
            this.#games.leave();
            contents.send('open-asked', folder);
          }
        },
        readGames: () => readList(this.#library).flatMap(({ games }) => games),
      },
    );
    this.window.on('closed', () => {
      this.#installing?.abort();
    });
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => {
      event.preventDefault();
    });
    this.#answerList();
    answerProfile(contents, settings, keys, account);
    listenForShortcuts(contents);
    void contents.loadURL(`${ORIGIN}/list.html`);
  }

  /** Resolves when every game has ended, after the window was closed. */
  get ended(): Promise<unknown> {
    return this.#games.ended;
  }

  /** The page that the designer sees: the open game, or the list. */
  get shownContents(): WebContents {
    return this.#games.shown ?? this.window.webContents;
  }

  #showList(): void {
    const { webContents: contents } = this.window;
    this.window.setTitle(TITLE);
    contents.focus();
    contents.send('list-shown');
  }

  #answerList(): void {
    this.#handle('read-list', async (): Promise<ListAnswer> => {
      const folders = readList(this.#library);
      const covers = await Promise.all(
        folders
          .flatMap(({ games }) => games)
          .map(async ({ folder }) => [folder, await readCover(folder)] as const),
      );
      return {
        ok: true,
        folders,
        running: this.#games.running,
        covers: Object.fromEntries(
          covers.flatMap(([folder, cover]) => (cover === null ? [] : [[folder, cover]])),
        ),
      };
    });
    this.#handle('add-folder', async (): Promise<Answer> => {
      const { filePaths } = await dialog.showOpenDialog(this.window, {
        title: 'Add a game, or a folder with several games',
        buttonLabel: 'Add',
        properties: ['openDirectory'],
      });
      const [folder] = filePaths;
      if (folder !== undefined) this.#library.add(folder);
      return { ok: true };
    });
    this.#handle('read-place', (): PlaceAnswer => ({ ok: true, place: this.#place.folder }));
    this.#handle('choose-place', async (): Promise<PlaceAnswer> => {
      const { filePaths } = await dialog.showOpenDialog(this.window, {
        title: 'Where do new games go?',
        buttonLabel: 'Choose',
        properties: ['openDirectory', 'createDirectory'],
      });
      const [folder] = filePaths;
      if (folder !== undefined) await this.#place.choose(folder);
      return { ok: true, place: this.#place.folder };
    });
    this.#handle('create-game', async (_event, name, isGuided): Promise<CreateAnswer> => {
      if (isGuided === true) this.#account.checkAi();
      const folder = await createGame(this.#place.folder, typeof name === 'string' ? name : '');
      if (isGuided === true) await writeGuide(folder, 'design');
      this.#library.add(folder);
      return { ok: true, folder };
    });
    this.#handle('remove-folder', async (_event, folder): Promise<Answer> => {
      const listed = readList(this.#library).find((entry) => entry.folder === folder);
      // Nobody could close a game that is no longer in the list.
      for (const game of listed?.games ?? []) await this.#close(game.folder);
      if (typeof folder === 'string') this.#library.remove(folder);
      return { ok: true };
    });
    this.#handle('trash-game', async (_event, listed): Promise<Answer> => {
      const folder = this.#readFolder(listed);
      await this.#close(folder);
      await shell.trashItem(folder);
      this.#library.remove(folder);
      return { ok: true };
    });
    this.#handle('open-game', async (_event, listed, trust, asItIs): Promise<OpenAnswer> => {
      const folder = this.#readFolder(listed);
      if (trust === true) this.#trusted.add(folder);
      if (!(await this.#mayRun(folder))) return { ok: false, asksTrust: true };
      if (asItIs !== true && !this.#games.running.includes(folder)) {
        const state = checkPackages(folder);
        if (state !== 'ready') return { ok: false, asksPackages: state };
      }
      await this.#games.open(folder);
      return { ok: true };
    });
    this.#handle('install-packages', async (_event, listed): Promise<Answer> => {
      const folder = this.#readFolder(listed);
      if (!(await this.#mayRun(folder))) throw new Problem('This folder is not trusted yet.');
      if (this.#installing) throw new Problem('Another installation runs already.');
      const installing = new AbortController();
      this.#installing = installing;
      try {
        await this.#stopWithPackagesOf(folder);
        await installPackages(folder, {
          home: app.getPath('userData'),
          signal: installing.signal,
          // For tests, and for a copy of the registry in a company.
          ...(process.env.STUDIO_REGISTRY && { registry: process.env.STUDIO_REGISTRY }),
          onProgress: (text) => {
            if (!this.window.isDestroyed()) this.window.webContents.send('install-progress', text);
          },
        });
      } finally {
        this.#installing = null;
      }
      return { ok: true };
    });
    this.#handle('cancel-install', (): Answer => {
      this.#installing?.abort();
      return { ok: true };
    });
    this.#handle('stop-game', async (_event, folder): Promise<Answer> => {
      if (typeof folder === 'string') await this.#games.askAndStop(folder);
      return { ok: true };
    });
  }

  /** Reads the folder of a game in the list. Throws a `Problem` for any other. */
  #readFolder(folder: unknown): string {
    const isListed = readList(this.#library).some((entry) =>
      entry.games.some((game) => game.folder === folder),
    );
    if (typeof folder !== 'string' || !isListed) {
      throw new Problem('This game is no longer in the list.');
    }
    return folder;
  }

  /** Ends a game before it goes. Throws a `Problem` when the designer keeps it open. */
  async #close(folder: string): Promise<void> {
    await this.#games.askAndStop(folder);
    if (this.#games.running.includes(folder)) {
      throw new Problem('The game is still open. Save your changes and close it first.');
    }
  }

  /** In the sandbox, a game can do no harm. Without one, the designer must trust its folder. */
  async #mayRun(folder: string): Promise<boolean> {
    return this.#trusted.has(folder) || (await findSandboxProblem()) === null;
  }

  /** Ends the games that use the same packages: they change below them. */
  async #stopWithPackagesOf(folder: string): Promise<void> {
    const root = findRoot(folder);
    for (const other of this.#games.running.filter((game) => findRoot(game) === root)) {
      await this.#games.askAndStop(other);
      if (this.#games.running.includes(other)) {
        throw new Problem('A game that uses the same packages is still open. Close it first.');
      }
    }
  }

  /** Answers with the text of a problem. An error would arrive without its own words. */
  #handle<A extends OpenAnswer | ListAnswer | PlaceAnswer | CreateAnswer>(
    channel: string,
    action: (event: IpcMainInvokeEvent, ...values: unknown[]) => A | Promise<A>,
  ): void {
    this.window.webContents.ipc.handle(channel, async (event, ...values: unknown[]) => {
      try {
        return await action(event, ...values);
      } catch (error) {
        if (!(error instanceof Problem)) console.error(error);
        return { ok: false, problem: error instanceof Error ? error.message : String(error) };
      }
    });
  }
}
