import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import electron from 'electron';
import { _electron, type ElectronApplication, type Frame, type Page } from 'playwright';
import { onTestFinished } from 'vitest';
import { findSandboxProblem } from '../../src/main/sandbox.js';
import { PLANS } from '../fake-sign-in.js';
import { createFolder } from '../folder.js';

/** Why there is no sandbox on this computer, or `null`. */
export const problem = await findSandboxProblem();

const repository = path.resolve(import.meta.dirname, '../..');
const bgs = path.join(repository, 'node_modules/@boardgame-studio/studio-cli/dist/main.js');

/** Makes a new game with `bgs create`. It uses the packages of this repository. */
export function createGame(): string {
  const parent = path.join(repository, 'test/.games');
  mkdirSync(parent, { recursive: true });
  const folder = path.join(createFolder(parent), 'dice');
  execFileSync(process.execPath, [bgs, 'create', folder, '--no-git'], { stdio: 'pipe' });
  // This repository has not all of them, and the app would ask to install the others.
  for (const part of ['core', 'client/dom']) {
    const file = path.join(folder, part, 'package.json');
    const own = JSON.parse(readFileSync(file, 'utf8')) as Readonly<Record<string, unknown>>;
    writeFileSync(file, JSON.stringify({ ...own, devDependencies: {} }));
  }
  // What `pnpm install` does with the packages of the game itself.
  for (const part of ['core', 'client/dom']) {
    const { name } = JSON.parse(readFileSync(path.join(folder, part, 'package.json'), 'utf8')) as {
      readonly name: string;
    };
    const link = path.join(folder, 'node_modules', name);
    mkdirSync(path.dirname(link), { recursive: true });
    symlinkSync(path.join(folder, part), link, 'junction');
  }
  return folder;
}

/** Makes a build of a game, as `bgs build` in its folder. */
export function buildGame(folder: string): void {
  runBgs(folder, 'build', '--keep');
}

export function runBgs(folder: string, ...parts: readonly string[]): void {
  execFileSync(process.execPath, [bgs, ...parts], { cwd: folder, stdio: 'pipe' });
}

export interface Studio {
  readonly app: ElectronApplication;
  /** The page with the list of games. */
  readonly list: Page;
  readonly home: string;
}

/** Makes a home for the app, with these folders in its list, and returns its environment. */
function createHome(folders: readonly string[], hasAi = false) {
  const home = createFolder();
  writeFileSync(path.join(home, 'library.json'), JSON.stringify({ folders }));
  // The platform is not there, so the plan that was saved holds.
  const platform = 'http://127.0.0.1:9';
  if (hasAi) {
    const app = { platform, issuer: platform, clientId: 'studio', tokens: '' };
    const saved = { ...app, username: 'ana', plan: PLANS.hobby };
    writeFileSync(path.join(home, 'sign-in.json'), JSON.stringify(saved));
  }
  const variables = process.env as Record<string, string>;
  return {
    home,
    env: {
      ...variables,
      BGS_HOME: home,
      STUDIO_APP_HOME: home,
      // `pnpm test:app:show` shows the windows.
      STUDIO_BACKGROUND: process.env.STUDIO_BACKGROUND ?? '1',
      ...(hasAi && { BGS_PLATFORM_URL: platform }),
    },
  };
}

/** Starts a program that starts the app itself. Throws when it fails. */
export async function runInApp(program: string, folders: readonly string[]): Promise<void> {
  const { env: own } = createHome(folders);
  // So that the program finds the same dialogs on each system.
  const env = { ...own, STUDIO_SANDBOX: 'off' };
  // In Node.js, the package is the path of the program.
  await promisify(execFile)(electron as unknown as string, [program], { env, timeout: 110_000 });
}

/** Starts the app with these folders in its list. `hasAi` signs in with a plan that has AI. */
export async function startStudio(
  folders: readonly string[],
  variables: Readonly<Record<string, string>> = {},
  { hasAi = false } = {},
): Promise<Studio> {
  const { home, env: own } = createHome(folders, hasAi);
  const env = { ...own, ...variables };
  const app = await _electron.launch({
    // Without the switch, a test would add a password to the keychain of the developer.
    args: ['--use-mock-keychain', repository],
    env,
  });
  let isClosed = false;
  app.on('close', () => {
    isClosed = true;
  });
  onTestFinished(async () => {
    if (!isClosed) await app.close();
  });
  const list = await app.firstWindow();
  list.setDefaultTimeout(20_000);
  // A tiling desktop makes a window narrow, and then its page is the one of a small screen. It leaves
  // a window alone whose size is fixed.
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.setResizable(false);
      window.setSize(1360, 860);
    }
  });
  return { app, list, home };
}

/** Does something that starts a game, and returns the page around the game. */
export async function waitForGame(
  app: ElectronApplication,
  action: () => Promise<void>,
): Promise<Page> {
  const [page] = await Promise.all([app.waitForEvent('window', { timeout: 30_000 }), action()]);
  page.setDefaultTimeout(20_000);
  return page;
}

/** Opens a game. Where there is no sandbox, it is not trusted yet. */
export const openGame = (
  { app, list }: Pick<Studio, 'app' | 'list'>,
  name: string,
): Promise<Page> =>
  waitForGame(app, async () => {
    await list
      .getByRole('button', { name: `Open ${name}` })
      .first()
      .click();
    if (problem !== null) await list.getByRole('button', { name: 'Trust and open' }).click();
  });

/** Opens the settings of the designer, at the right of the top bar. */
export async function openSettings(page: Page): Promise<void> {
  await page.getByRole('banner').getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('dialog', { name: 'Settings' }).waitFor();
}

export async function closeSettings(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'detached' });
}

/** The page of the game itself, when it has loaded. */
export async function getGameFrame(page: Page): Promise<Frame> {
  await page.getByRole('button', { name: 'Start the playtest' }).waitFor();
  const [, frame] = page.frames();
  if (!frame) throw new Error('The game has no page.');
  return frame;
}

/**
 * Presses keys such as `CmdOrCtrl+W` as a keyboard does, on the page that the designer sees. Keys of
 * Playwright go to the page alone, and never to the app.
 */
export async function pressKeys(app: ElectronApplication, keys: string): Promise<void> {
  await sendKeys(app, keys, ['keyDown', 'keyUp']);
}

/** Holds the command key down, or lets it go, on the page that the designer sees. */
export async function holdCommandKey(app: ElectronApplication, isHeld: boolean): Promise<void> {
  const key = process.platform === 'darwin' ? 'Meta' : 'Control';
  await sendKeys(app, key, [isHeld ? 'keyDown' : 'keyUp']);
}

async function sendKeys(app: ElectronApplication, keys: string, types: ('keyDown' | 'keyUp')[]) {
  await app.evaluate(
    ({ BrowserWindow }, { parts, types }) => {
      const [window] = BrowserWindow.getAllWindows();
      // The view of an open game lies above the page with the list.
      const views = window?.contentView.children.filter((view) => view.getVisible()) ?? [];
      const shown = views.map((view) => ('webContents' in view ? view.webContents : null)).at(-1);
      const contents = (shown ?? window?.webContents) as Electron.WebContents | undefined;
      const main = process.platform === 'darwin' ? 'meta' : 'control';
      const modifiers = parts
        .slice(0, -1)
        .map((part) => ({ CmdOrCtrl: main, Ctrl: 'control', Shift: 'shift' })[part] ?? part);
      const keyCode = parts.at(-1) ?? '';
      for (const type of types) {
        contents?.sendInputEvent({ type, keyCode, modifiers: modifiers as 'meta'[] });
      }
    },
    { parts: keys.split('+'), types },
  );
}
