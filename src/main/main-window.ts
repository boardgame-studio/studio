import path from 'node:path';
import {
  BrowserWindow,
  dialog,
  session,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron';
import { type Library, Problem, type SettingsStore } from '@boardgame-studio/studio-project';
import type { Answer, ListAnswer, OpenAnswer } from '../shared/bridge.js';
import { BACKGROUND, GameViews } from './game-views.js';
import type { Keys } from './keys.js';
import { answerWithPage } from './pages.js';
import { readList } from './read-list.js';
import { findSandboxProblem } from './sandbox.js';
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
  readonly #games: GameViews;

  constructor(library: Library, trusted: TrustedFolders, settings: SettingsStore, keys: Keys) {
    this.#library = library;
    this.#trusted = trusted;
    this.window = new BrowserWindow({
      width: 1360,
      height: 860,
      minWidth: 640,
      minHeight: 480,
      title: TITLE,
      backgroundColor: BACKGROUND,
      webPreferences: {
        preload: path.join(import.meta.dirname, '../preload/list.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const { webContents: contents } = this.window;
    this.#games = new GameViews(this.window, settings, keys, () => {
      this.#showList();
    });
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => {
      event.preventDefault();
    });
    this.#answerList();
    void contents.loadURL(`${ORIGIN}/list.html`);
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
    this.#handle('read-list', (): ListAnswer => ({
      ok: true,
      folders: readList(this.#library),
      running: this.#games.running,
    }));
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
    this.#handle('remove-folder', (_event, folder): Answer => {
      if (typeof folder === 'string') this.#library.remove(folder);
      return { ok: true };
    });
    this.#handle('open-game', async (_event, folder, trust): Promise<OpenAnswer> => {
      const isListed = readList(this.#library).some((entry) =>
        entry.games.some((game) => game.folder === folder),
      );
      if (typeof folder !== 'string' || !isListed) {
        throw new Problem('This game is no longer in the list.');
      }
      if (trust === true) this.#trusted.add(folder);
      // In the sandbox, a game can do no harm.
      if (!this.#trusted.has(folder) && (await findSandboxProblem()) !== null) {
        return { ok: false, asksTrust: true };
      }
      await this.#games.open(folder);
      return { ok: true };
    });
    this.#handle('stop-game', async (_event, folder): Promise<Answer> => {
      if (typeof folder === 'string') await this.#games.askAndStop(folder);
      return { ok: true };
    });
  }

  /** Answers with the text of a problem. An error would arrive without its own words. */
  #handle<A extends OpenAnswer | ListAnswer>(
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
