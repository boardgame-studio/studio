import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ElectronApplication } from 'playwright';
import { expect, it, vi } from 'vitest';
import { startFakeSignIn } from '../fake-sign-in.js';
import { buildGame, createGame, getGameFrame, openGame, runBgs, startStudio } from './studio.js';

/** Where the app sent the browser. No browser opens in a test. */
const catchBrowser = (app: ElectronApplication) =>
  app.evaluate(({ shell }) => {
    shell.openExternal = (url) => {
      (globalThis as { opened?: string }).opened = url;
      return Promise.resolve();
    };
  });
const readOpened = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as { opened?: string }).opened ?? '');

it('signs in, uploads without a key, and shows what is on the platform', async () => {
  const platform = await startFakeSignIn();
  const folder = createGame();
  buildGame(folder);
  runBgs(folder, 'simulate', '--bots', 'Random,Random', '--matches', '4');
  const results = path.join(folder, '.bgs/0.1.0/simulations');
  const [result = ''] = readdirSync(results);
  const { createdAt } = JSON.parse(readFileSync(path.join(results, result), 'utf8')) as {
    createdAt: string;
  };
  const studio = await startStudio([folder], { BGS_PLATFORM_URL: platform.url });
  const page = await openGame(studio, '');
  await getGameFrame(page);
  await catchBrowser(studio.app);
  const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
  await menu.getByRole('button', { name: 'Builds' }).click();

  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Go on in your browser…').waitFor();
  const address = await vi.waitUntil(() => readOpened(studio.app));
  expect((await platform.allow(address)).status).toBe(200);
  await page.getByText('You are signed in.').waitFor();
  await page.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'detached' });

  const manifest = JSON.parse(
    readFileSync(path.join(folder, '.bgs/0.1.0/build/manifest.json'), 'utf8'),
  ) as { contentHash: string };
  const build = { version: '0.1.0', contentHash: manifest.contentHash, isRelease: false };
  platform.there.page = '/ana/dice';
  platform.there.builds = [build];
  await page.getByRole('button', { name: /^Upload / }).click();
  await page.getByRole('button', { name: 'Upload it' }).click();
  await page.getByText('Uploaded', { exact: true }).waitFor();
  expect(platform.uploads).toMatchObject([{ url: '/api/uploads/builds' }]);
  await page.getByRole('button', { name: 'Open the game on the platform' }).click();
  await vi.waitFor(async () => {
    expect(await readOpened(studio.app)).toBe(`${platform.url}/ana/dice`);
  });

  // The build of the result is there now, and then the result too.
  const link = '/ana/dice/simulation-lab/one';
  platform.there.results = [{ version: '0.1.0', startedAt: Date.parse(createdAt), page: link }];
  await menu.getByRole('button', { name: 'Simulation Lab' }).click();
  await page.getByText('Uploaded', { exact: true }).waitFor();
  await page.getByRole('button', { name: /^2 × Random/ }).click();
  await page.getByRole('button', { name: 'Open it on the platform' }).click();
  await vi.waitFor(async () => {
    expect(await readOpened(studio.app)).toBe(`${platform.url}${link}`);
  });

  await menu.getByRole('button', { name: 'Settings' }).click();
  await page.getByText('Signed in as ana').waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  expect(platform.refresh.size).toBe(0);
});
