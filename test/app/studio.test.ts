import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { startFakePlatform } from '../fake-platform.js';
import { startFakeRegistry } from '../fake-registry.js';
import { createFolder } from '../folder.js';
import {
  buildGame,
  closeSettings,
  createGame,
  getGameFrame,
  openGame,
  openSettings,
  problem,
  runInApp,
  startStudio,
  waitForGame,
} from './studio.js';

/** The processes whose command names this folder. */
const findProcesses = (folder: string) =>
  execFileSync('ps', ['-Ao', 'pid=,command='], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.includes(` serve ${folder}`));

const readVersion = (folder: string) =>
  (
    JSON.parse(readFileSync(path.join(folder, 'game.json'), 'utf8')) as {
      readonly version?: string;
    }
  ).version ?? '0.0.0';

describe('the app', () => {
  it('asks before it runs a game without a sandbox, and only once', async () => {
    const folder = createGame();
    const studio = await startStudio([folder], { STUDIO_SANDBOX: 'off' });
    const { app, list, home } = studio;
    await list.getByRole('button', { name: /^Open / }).click();
    await list.getByText('Do you trust this folder?').waitFor();
    expect(findProcesses(folder)).toEqual([]);
    await list.getByRole('button', { name: 'Not now' }).click();
    expect(findProcesses(folder)).toEqual([]);
    expect(existsSync(path.join(home, 'trusted-folders.json'))).toBe(false);

    const page = await waitForGame(app, async () => {
      await list.getByRole('button', { name: /^Open / }).click();
      await list.getByRole('button', { name: 'Trust and open' }).click();
    });
    await getGameFrame(page);
    expect(findProcesses(folder)).toHaveLength(1);
    await page.getByRole('button', { name: 'Your projects' }).click();
    await list.getByRole('button', { name: /^Stop / }).click();
    await vi.waitFor(() => {
      expect(findProcesses(folder)).toEqual([]);
    }, 5000);
    const again = await waitForGame(app, () =>
      list.getByRole('button', { name: /^Open / }).click(),
    );
    await getGameFrame(again);
    const own = `-${app.process().pid}-`;
    const findTemporary = () =>
      readdirSync(tmpdir()).filter(
        (name) => name.startsWith('boardgame-studio-') && name.includes(own),
      );
    expect(findTemporary()).toHaveLength(1);
    await app.close();
    expect(findTemporary()).toEqual([]);
    await vi.waitFor(() => {
      expect(findProcesses(folder)).toEqual([]);
    }, 5000);
  });

  it.skipIf(problem !== null)('makes a new game, and installs its packages', async () => {
    // It has none of the packages, so the installation ends with a problem.
    const registry = await startFakeRegistry([]);
    const { app, list } = await startStudio([], { STUDIO_REGISTRY: registry }, { hasAi: true });
    const place = createFolder();
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    }, place);
    await list.getByRole('button', { name: 'New game…' }).click();
    await list.getByRole('button', { name: 'Choose another place' }).click();
    await list.getByLabel('Name').fill('Cave Café');
    await list.getByLabel('With AIDA, the AI Design Assistant').check();
    const folder = path.join(place, 'cave-cafe');
    await list.getByText(folder).waitFor();
    await list.getByRole('button', { name: 'Create and open' }).click();
    await list.getByText('does not exist').waitFor();
    await list.getByRole('heading', { name: 'Cave Café' }).waitFor();
    expect(existsSync(path.join(folder, 'game.json'))).toBe(true);
    expect(existsSync(path.join(folder, '.bgs/guide.json'))).toBe(true);

    await list.getByRole('button', { name: 'New game…' }).click();
    await list.getByLabel('Name').fill('Cave cafe');
    await list.getByRole('button', { name: 'Create and open' }).click();
    await list.getByRole('dialog').getByText('exists already').waitFor();
  });

  it.skipIf(problem !== null)('installs the packages of a game before it opens', async () => {
    const cli = '@boardgame-studio/studio-cli';
    const registry = await startFakeRegistry([
      {
        name: cli,
        version: '1.0.0',
        bin: { bgs: 'bgs.js' },
        files: { 'bgs.js': 'console.error("This is the fake bgs.")' },
      },
    ]);
    const folder = createFolder();
    cpSync(createGame(), folder, {
      recursive: true,
      filter: (file) => path.basename(file) !== 'node_modules',
    });
    const parts = { '.': { [cli]: '1.0.0' }, core: {}, 'client/dom': {} };
    for (const [part, devDependencies] of Object.entries(parts)) {
      writeFileSync(
        path.join(folder, part, 'package.json'),
        JSON.stringify({
          name: `fake-${path.basename(path.resolve(folder, part)).toLowerCase()}`,
          devDependencies,
        }),
      );
    }
    const { list, home } = await startStudio([folder], { STUDIO_REGISTRY: registry });
    await list.getByRole('button', { name: /^Open / }).click();
    await list.getByText(/^Install the packages of/).waitFor();
    await list.getByRole('button', { name: 'Not now' }).click();
    expect(existsSync(path.join(folder, 'node_modules'))).toBe(false);

    await list.getByRole('button', { name: /^Open / }).click();
    await list.getByRole('button', { name: 'Install and open' }).click();
    // The new `bgs` runs.
    await list.getByText('This is the fake bgs.').waitFor();
    expect(existsSync(path.join(folder, 'node_modules', cli, 'bgs.js'))).toBe(true);
    expect(existsSync(path.join(home, 'packages'))).toBe(true);
  });

  it.skipIf(problem !== null)(
    'runs a game in the sandbox, and uploads its build, without a question',
    async () => {
      const folder = createGame();
      buildGame(folder);
      const { sent, url } = await startFakePlatform();
      const { app, list, home } = await startStudio([folder], {
        BGS_PLATFORM_URL: url,
        BGS_UPLOAD_KEY: 'bgs_upload_test',
      });
      const page = await waitForGame(app, () =>
        list.getByRole('button', { name: /^Open / }).click(),
      );
      const game = await getGameFrame(page);
      await page.getByRole('button', { name: 'Start the playtest' }).click();
      await game.getByRole('button', { name: 'Roll' }).waitFor();
      // The page is loaded again after a change in the code.
      const file = path.join(folder, 'client/dom/src/board.ts');
      writeFileSync(file, readFileSync(file, 'utf8').replaceAll("'Roll'", "'Throw'"));
      await page.frameLocator('iframe').getByRole('button', { name: 'Throw' }).waitFor();

      const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
      await menu.getByRole('button', { name: 'Builds' }).click();
      await page.getByRole('button', { name: /^Upload / }).click();
      await page.getByRole('button', { name: 'Upload it' }).click();
      await vi.waitFor(() => {
        expect(sent).toMatchObject([
          { url: '/api/uploads/builds', key: 'Bearer bgs_upload_test', body: { analytics: null } },
        ]);
      }, 10_000);
      expect(Object.keys(sent[0]?.body.files as object)).toContain('manifest.json');
      await page
        .getByText(/^Uploaded /)
        .first()
        .waitFor();
      expect(existsSync(path.join(home, 'trusted-folders.json'))).toBe(false);
    },
  );

  it('shows a game inside its one window, and keeps the match while the list is open', async () => {
    const studio = await startStudio([createGame()]);
    const { app, list } = studio;
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    const readWindows = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => ({
          title: window.getTitle(),
          views: window.contentView.children.length,
        })),
      );
    const [opened, ...others] = await readWindows();
    expect(others).toEqual([]);
    expect(opened?.title).toMatch(/ - Boardgame Studio$/);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();

    await page.getByRole('button', { name: 'Your projects' }).click();
    await list.getByRole('button', { name: /^Continue / }).waitFor();
    const [left] = await readWindows();
    expect(left?.title).toBe('Boardgame Studio');
    expect(left?.views).toBe((opened?.views ?? 0) - 1);
    await list.getByRole('button', { name: /^Continue / }).click();
    await vi.waitFor(async () => {
      expect(await readWindows()).toEqual([opened]);
    });
    // The match goes on, so there is a move to take back.
    await page.getByRole('button', { name: 'Undo' }).click();

    // The game ends with the window, and opens again in the next one.
    const [again] = await Promise.all([
      app.waitForEvent('window'),
      app.evaluate(({ app, BrowserWindow }) => {
        const [window] = BrowserWindow.getAllWindows();
        // As a click on the icon in the Dock.
        window?.once('closed', () => setImmediate(() => app.emit('activate')));
        window?.close();
      }),
    ]);
    const next = await waitForGame(app, () =>
      again.getByRole('button', { name: /^Open / }).click(),
    );
    await getGameFrame(next);
  });

  it('shows the other pages of the menu, and keeps the match behind them', async () => {
    const studio = await startStudio([createGame()], {}, { hasAi: true });
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
    const undo = page.getByRole('button', { name: 'Undo' });
    await undo.waitFor();
    for (const name of ['Code', 'Builds', 'Simulation Lab', 'AIDA']) {
      await menu.getByRole('button', { name }).click();
      await page
        .getByRole('heading', {
          name: name === 'AIDA' ? 'AIDA AI Design Assistant' : name,
          exact: true,
        })
        .waitFor({ state: 'attached' });
      expect(await undo.isVisible()).toBe(false);
      expect(await page.locator('iframe').isVisible()).toBe(false);
    }
    await menu.getByRole('button', { name: 'Playtest' }).click();
    await undo.click();
  });

  it('plays a match, saves it, and replays it', async () => {
    const folder = createGame();
    const studio = await startStudio([folder]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    // The tools start as icons in each match and replay.
    await page.getByRole('button', { name: 'Open the tools' }).click();
    await page.getByRole('tab', { name: 'Saves' }).click();
    await page.getByLabel('Name', { exact: true }).fill('First roll');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved "First roll" at revision').waitFor();
    const file = path.join(folder, `.bgs/${readVersion(folder)}/saves/First roll.json`);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveProperty('revision');

    await page.getByRole('button', { name: 'Replay First roll' }).click();
    await page.getByRole('button', { name: 'Open the tools' }).click();
    await page.getByRole('tab', { name: 'State' }).click();
    await page.getByRole('tab', { name: 'Player view' }).click();
    await page.getByRole('tab', { name: 'Timeline' }).click();
    await page.getByRole('searchbox', { name: 'Search the moves' }).fill('roll');
    await page.getByText(/^1 of 1 moves/).waitFor();
    const bar = page.getByRole('region', { name: 'Replay', exact: true });
    await page.getByRole('button', { name: 'Open the timeline' }).click();
    await bar.getByRole('img', { name: /^Turns, from/ }).waitFor();
    await page.getByRole('button', { name: 'Your projects' }).click();
  });

  it('plays a build of the game, and the files as they are now', async () => {
    const folder = createGame();
    buildGame(folder);
    const studio = await startStudio([folder]);
    const page = await openGame(studio, '');
    await getGameFrame(page);
    const select = page.getByLabel('Build', { exact: true });
    expect(await select.textContent()).toMatch(/^Latest/);
    await select.click();
    await page.getByRole('option').nth(1).click();
    await page.locator('iframe[src*="-build-"]').waitFor();
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
  });

  it('keeps a playtest, also when the app closes during the match', async () => {
    const folder = createGame();
    const studio = await startStudio([folder]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    const kept = path.join(folder, '.bgs', readVersion(folder), 'playtests');
    await vi.waitFor(() => {
      expect(readdirSync(kept)).toHaveLength(1);
    }, 5000);
    await studio.app.close();

    const again = await openGame(await startStudio([folder]), '');
    const menu = again.getByRole('navigation', { name: 'Pages of Dice' });
    const unfinished = again.getByRole('region', { name: 'Unfinished matches' });
    const replays = again.getByRole('region', { name: 'Replays' });
    const bar = again.getByRole('region', { name: 'Replay', exact: true });
    await unfinished.waitFor();
    expect(await replays.count()).toBe(0);

    // A replay belongs to its page, and ends when the designer goes back to Playtest.
    await menu.getByRole('button', { name: 'Replays' }).click();
    await replays.getByRole('button', { name: /^Watch / }).click();
    await bar.waitFor();
    await menu.getByRole('button', { name: 'Code' }).click();
    await menu.getByRole('button', { name: 'Replays' }).click();
    await bar.waitFor();
    await again.getByRole('button', { name: 'Close replay' }).click();
    await replays.getByRole('button', { name: /^Watch / }).click();
    await bar.waitFor();
    await menu.getByRole('button', { name: 'Playtest' }).click();

    await unfinished.getByRole('button', { name: /^Continue / }).click();
    await again.getByRole('button', { name: 'Undo' }).click();
    // A match goes on behind the list.
    await menu.getByRole('button', { name: 'Replays' }).click();
    await replays.waitFor();
    await menu.getByRole('button', { name: 'Playtest' }).click();
    await again.getByRole('button', { name: 'Leave match' }).waitFor();
  });

  it('encrypts the key for uploads, and never shows it', async () => {
    const studio = await startStudio([createGame()]);
    const file = path.join(studio.home, 'keys.json');
    const plain = path.join(studio.home, '.env');
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    // During a match, the top bar belongs to the match. Every other page has the settings.
    const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
    await menu.getByRole('button', { name: 'Settings' }).click();
    await openSettings(page);
    const form = page.locator('form').filter({ has: page.getByLabel('Upload key') });
    const store = form.getByRole('button', { name: 'Store key' });
    await page.getByLabel('Upload key').fill('something else');
    await store.click();
    await page
      .getByRole('alert')
      .getByText(/not an upload key/)
      .waitFor();
    expect(existsSync(file)).toBe(false);
    await page.getByLabel('Upload key').fill('BGS_UPLOAD_KEY=bgs_upload_test');
    await store.click();
    await page.getByText(/^A key is stored/).waitFor();
    await form.getByText(/keeps it encrypted/).waitFor();
    await form.getByText('Key stored and encrypted').waitFor();
    expect(readFileSync(file, 'utf8')).toContain('"platform"');
    expect(readFileSync(file, 'utf8')).not.toContain('bgs_upload_test');
    expect(existsSync(plain)).toBe(false);
    expect(await page.getByLabel('Upload key').inputValue()).toBe('');
    expect(await page.content()).not.toContain('bgs_upload_test');
    await page.getByRole('button', { name: 'Remove key' }).click();
    await page.getByRole('button', { name: 'Remove it' }).click();
    // The form of the other key says the same.
    await form.getByText('No key is stored.').waitFor();
    // One that `bgs` has stored in a terminal can move into the app.
    writeFileSync(plain, 'BGS_UPLOAD_KEY=bgs_upload_plain\n');
    await closeSettings(page);
    await openSettings(page);
    await form.getByRole('button', { name: 'Encrypt the stored key' }).click();
    // Said beside the button, not only at the top of the page.
    await form.getByRole('status').getByText('The stored key is encrypted now.').waitFor();
    await form.getByText(/keeps it encrypted/).waitFor();
    expect(readFileSync(plain, 'utf8')).not.toContain('bgs_upload_plain');
    // The match went on behind the settings.
    await closeSettings(page);
    await menu.getByRole('button', { name: 'Playtest' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
  });

  it('leads from the menu of a game to the same page of another one, and the first goes on', async () => {
    const [first, second] = [createGame(), createGame()];
    const manifest = path.join(second, 'game.json');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('"Dice"', '"Dice of a friend"'));
    const { app, list } = await startStudio([first, second]);
    const page = await openGame({ app, list }, 'Dice');
    await getGameFrame(page);
    const menu = page.getByRole('navigation', { name: 'Pages of Dice', exact: true });
    await menu.getByRole('button', { name: 'Builds' }).click();
    await page.getByRole('separator', { name: 'Edge of the menu' }).dblclick();
    await menu.getByText('Builds').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Dice. Choose another game' }).click();
    const other = await waitForGame(app, async () => {
      await page.getByRole('dialog').getByRole('button', { name: 'Dice of a friend' }).click();
      if (problem !== null) await list.getByRole('button', { name: 'Trust and open' }).click();
    });
    // It is on the same page, and its menu is folded too.
    await other.getByRole('heading', { name: 'Builds', exact: true }).waitFor();
    const pages = other.getByRole('navigation', { name: 'Pages of Dice of a friend' });
    expect(await pages.getByText('Builds').isVisible()).toBe(false);
    await pages.getByRole('button', { name: 'Code' }).click();
    await other.getByRole('button', { name: 'Dice of a friend. Choose another game' }).click();
    await other.getByRole('button', { name: 'All your projects' }).click();
    await list.getByRole('button', { name: 'Continue Dice', exact: true }).waitFor();
    await list.getByRole('button', { name: 'Continue Dice of a friend' }).waitFor();

    // Also when the other one runs already.
    await list.getByRole('button', { name: 'Continue Dice of a friend' }).click();
    await other.getByRole('button', { name: 'Dice of a friend. Choose another game' }).click();
    await other.getByRole('dialog').getByRole('button', { name: 'Dice', exact: true }).click();
    await page.getByRole('button', { name: 'Run tests' }).waitFor();
    await page.getByRole('button', { name: 'Your projects' }).click();

    // The list can be searched, and be a list instead of a board.
    await list.getByRole('searchbox').fill('friend');
    const cards = list.getByRole('button', { name: /^Continue / });
    await cards.nth(1).waitFor({ state: 'detached' });
    expect(await cards.count()).toBe(1);
  });

  it('removes a game from the list, or with its files, after a question', async () => {
    const [first, second] = [createGame(), createGame()];
    const manifest = path.join(second, 'game.json');
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('"Dice"', '"Dice of a friend"'));
    const studio = await startStudio([first, second]);
    const { app, list } = studio;
    // Not the trash of whoever runs the tests.
    await app.evaluate(({ shell }) => {
      shell.trashItem = (file) => {
        process.getBuiltinModule('fs').rmSync(file, { recursive: true });
        return Promise.resolve();
      };
    });
    const remove = list.getByRole('button', { name: 'Remove Dice', exact: true });
    await remove.click();
    await list.getByRole('button', { name: 'Keep it' }).click();
    await remove.click();
    await list.getByRole('button', { name: 'Remove it', exact: true }).click();
    await remove.waitFor({ state: 'detached' });
    expect(existsSync(first)).toBe(true);

    await list.getByRole('button', { name: 'Remove Dice of a friend' }).click();
    await list.getByRole('switch', { name: 'Also move its files to the Trash' }).click();
    await list.getByRole('button', { name: 'Move it to the Trash' }).click();
    await list.getByText('No games yet').waitFor();
    // No browser opens in a test.
    await studio.app.evaluate(({ Menu, shell }) => {
      const opened: string[] = [];
      Object.assign(globalThis, { opened });
      shell.openExternal = (url) => {
        opened.push(url);
        return Promise.resolve();
      };
      Menu.getApplicationMenu()?.getMenuItemById('docs')?.click();
    });
    await list.getByRole('button', { name: 'How to make a game' }).click();
    await expect
      .poll(() => studio.app.evaluate(() => (globalThis as { opened?: string[] }).opened))
      .toEqual(['https://docs.cardboardgames.dev', 'https://docs.cardboardgames.dev/start/']);
    expect(existsSync(second)).toBe(false);
  });

  it('shows only the icons of the menu when the designer wants, and remembers it', async () => {
    const page = await openGame(await startStudio([createGame()]), '');
    await getGameFrame(page);
    const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
    // A window manager can have made the window narrow, where the menu has only icons.
    await page.setViewportSize({ width: 1360, height: 860 });
    await menu.getByText('Replays').waitFor();
    const edge = page.getByRole('separator', { name: 'Edge of the menu' });
    await edge.dblclick();
    await menu.getByText('Replays').waitFor({ state: 'hidden' });
    await page.reload();
    await menu.getByRole('button', { name: 'Replays' }).click();
    await page.getByRole('heading', { name: 'Replays' }).waitFor();
    await edge.dblclick();
    await menu.getByText('Replays').waitFor();

    // Dragging the edge far enough does the same, also over the game.
    const box = await edge.boundingBox();
    if (!box) throw new Error('There is no edge.');
    await page.mouse.move(box.x + 5, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(150, box.y + 200, { steps: 5 });
    await menu.getByText('Replays').waitFor();
    await page.mouse.move(20, box.y + 200, { steps: 5 });
    await menu.getByText('Replays').waitFor({ state: 'hidden' });
    await page.mouse.move(200, box.y + 200, { steps: 5 });
    await page.mouse.up();
    await menu.getByText('Replays').waitFor();
    expect((await menu.boundingBox())?.width).toBeCloseTo(200, -1);
  });

  it('gives a game no way out', async () => {
    let requests = 0;
    const other = createServer((_request, response) => {
      requests++;
      response.setHeader('access-control-allow-origin', '*').end('private');
    }).listen(0, '127.0.0.1');
    onTestFinished(() => {
      other.close();
    });
    await new Promise((resolve) => other.once('listening', resolve));
    const { port } = other.address() as AddressInfo;

    const studio = await startStudio([createGame()]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    const found = await game.evaluate(async (port) => {
      const results: Record<string, unknown> = {};
      const attempt = async (name: string, action: () => unknown) => {
        const silence = new Promise((resolve) => setTimeout(resolve, 3000, 'refused'));
        results[name] = await Promise.race([
          Promise.resolve()
            .then(action)
            .catch(() => 'refused'),
          silence,
        ]);
      };
      const get = async (url: string, options?: RequestInit) => {
        const { status, type } = await fetch(url, options);
        return `${type} ${status}`;
      };
      const studio = `http://localhost:${location.port}`;
      await attempt('own files', () => get('/bgs/game'));
      await attempt('bridge', () => typeof (window as { studio?: unknown }).studio);
      await attempt('node', () => typeof (globalThis as { require?: unknown }).require);
      await attempt('internet', () => get('https://example.com/', { mode: 'no-cors' }));
      await attempt('plain internet', () => get('http://example.com/', { mode: 'no-cors' }));
      await attempt('program', () => get(`http://127.0.0.1:${port}/`));
      await attempt('program by name', () => get(`http://localhost:${port}/`));
      await attempt('api', () => get(`${studio}/api/settings`));
      await attempt('api without cors', () => get(`${studio}/api/settings`, { mode: 'no-cors' }));
      await attempt('own api', () => get('/api/settings'));
      await attempt(
        'websocket',
        () =>
          new Promise((resolve, reject) => {
            const socket = new WebSocket(`ws://127.0.0.1:${port}/`);
            socket.onopen = resolve;
            socket.onerror = reject;
          }),
      );
      await attempt('image', () => {
        const image = new Image();
        image.src = `http://127.0.0.1:${port}/image.png`;
        return image.decode();
      });
      await attempt('worker', () => {
        const code = `fetch('http://127.0.0.1:${port}/').then(() => postMessage('reached'), () => postMessage('refused'))`;
        const worker = new Worker(URL.createObjectURL(new Blob([code])));
        return new Promise((resolve) => {
          worker.onmessage = ({ data }) => {
            resolve(data);
          };
        });
      });
      await attempt('window', () => (window.open('https://example.com/') ? 'opened' : 'refused'));
      await attempt('camera', async () => {
        await navigator.mediaDevices.getUserMedia({ video: true });
        return 'given';
      });
      await attempt('clipboard', () => navigator.clipboard.readText());
      await attempt('webrtc', async () => {
        const connection = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        connection.createDataChannel('x');
        let candidates = 0;
        connection.onicecandidate = ({ candidate }) => {
          if (candidate && candidate.candidate !== '') candidates++;
        };
        await connection.setLocalDescription();
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return candidates;
      });
      return results;
    }, port);
    expect(found).toEqual({
      'own files': 'basic 200',
      bridge: 'undefined',
      node: 'undefined',
      internet: 'refused',
      'plain internet': 'refused',
      program: 'refused',
      'program by name': 'refused',
      api: 'refused',
      'api without cors': 'refused',
      'own api': 'basic 403',
      websocket: 'refused',
      image: 'refused',
      worker: 'refused',
      window: 'refused',
      camera: 'refused',
      clipboard: 'refused',
      webrtc: 0,
    });
    expect(requests).toBe(0);

    const before = page.url();
    await game
      .evaluate(() => {
        if (window.top) window.top.location.href = 'https://example.com/';
      })
      .catch(() => undefined);
    await page.waitForTimeout(500);
    expect(page.url()).toBe(before);
  });

  it('stays alive when a game is stuck, and loads it again', async () => {
    await runInApp(path.join(import.meta.dirname, 'stuck-game.mjs'), [createGame()]);
    // Each step has a limit of its own, which says what did not happen. A slow computer needs the time.
  }, 120_000);
});
