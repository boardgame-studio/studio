import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ElectronApplication } from 'playwright';
import { expect, it, vi } from 'vitest';
import { startFakeAnthropic } from '../fake-anthropic.js';
import { PLANS, startFakeSignIn } from '../fake-sign-in.js';
import {
  buildGame,
  closeSettings,
  createGame,
  getGameFrame,
  openGame,
  openSettings,
  runBgs,
  startStudio,
} from './studio.js';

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

  await page.locator('.page').getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Go on in your browser…').first().waitFor();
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

  // The numbers are there once the game has a release.
  expect(await menu.getByRole('button', { name: 'Analytics' }).count()).toBe(0);
  platform.there.builds = [{ ...build, isRelease: true }];
  await page.evaluate("window.dispatchEvent(new Event('focus'))");
  await menu.getByRole('button', { name: 'Analytics' }).click();
  await page.getByText('Build 0.1.0, 2 moves in 1 min').waitFor();
  await page.getByRole('button', { name: 'Watch' }).click();
  await vi.waitFor(async () => {
    expect(await readOpened(studio.app)).toBe(`${platform.url}/play/${'a'.repeat(64)}/replay`);
  });
  // The picture of the account, as on the website.
  await page.locator('button[aria-label="Your account, ana"] img[src^="data:image/png"]').waitFor();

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

  await page.getByRole('button', { name: 'Your account, ana' }).waitFor();
  await openSettings(page);
  await page.getByText('Signed in as ana').waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  expect(platform.refresh.size).toBe(0);
});

it('uses the AI of the plan, and not the key', async () => {
  const platform = await startFakeSignIn();
  platform.account.plan = PLANS.designer;
  const included = await startFakeAnthropic([[{ type: 'text', text: 'With your plan.' }]]);
  const own = await startFakeAnthropic([[{ type: 'text', text: 'With your key.' }]]);
  platform.ai.model = included.url;
  const studio = await startStudio([createGame()], {
    BGS_PLATFORM_URL: platform.url,
    ANTHROPIC_BASE_URL: own.url,
    ANTHROPIC_API_KEY: 'test',
  });
  const page = await openGame(studio, '');
  await getGameFrame(page);
  await catchBrowser(studio.app);
  const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
  await openSettings(page);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await platform.allow(await vi.waitUntil(() => readOpened(studio.app)));
  await page.getByText('Signed in as ana').waitFor();
  await closeSettings(page);
  await menu.getByRole('button', { name: 'AIDA' }).click();

  const box = page.getByLabel('Your message');
  await page.getByText('goes through our server to Anthropic. We').waitFor();
  expect(await box.count()).toBe(0);
  await page.getByRole('button', { name: 'Use the AI of my plan' }).click();
  await page.getByText('$7.42 of $10.00 left for AI this month. It renews on January 1.').waitFor();
  await box.fill('Hello');
  platform.ai.balance = { ...platform.ai.balance, leftDollars: 0.3, canStart: false };
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByText('The AI of your plan is used up').waitFor();
  expect(await box.inputValue()).toBe('Hello');

  platform.ai.balance = { ...platform.ai.balance, leftDollars: 6, canStart: true };
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByText('With your plan.').waitFor();
  await page.getByText('$6.00').waitFor();
  expect(own.requests).toHaveLength(0);

  await openSettings(page);
  await page.getByRole('dialog').getByText('$6.00').waitFor();
  await page.getByRole('combobox', { name: 'Which AI' }).click();
  await page.getByRole('option', { name: 'Your own key for Anthropic' }).click();
  await closeSettings(page);
  await menu.getByRole('button', { name: 'AIDA' }).click();
  await box.fill('And now?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByText('With your key.').waitFor();
  expect(included.requests).toHaveLength(1);
});

it('shows AI only with a plan that has it, and when the designer wants it', async () => {
  const platform = await startFakeSignIn();
  const folder = createGame();
  buildGame(folder);
  mkdirSync(path.join(folder, '.bgs'), { recursive: true });
  writeFileSync(path.join(folder, '.bgs/guide.json'), '{"step":"design"}');
  const studio = await startStudio([folder], { BGS_PLATFORM_URL: platform.url });
  await studio.list.getByRole('button', { name: 'New game…' }).click();
  await studio.list.getByLabel('Name').waitFor();
  expect(await studio.list.getByText('With AIDA, the AI Design Assistant').count()).toBe(0);
  await studio.list.getByRole('button', { name: 'Cancel' }).click();

  // Without AI, a game in a guided start opens like any other.
  const page = await openGame(studio, '');
  await getGameFrame(page);
  await catchBrowser(studio.app);
  const menu = page.getByRole('navigation', { name: 'Pages of Dice' });
  const agent = menu.getByRole('button', { name: 'AIDA' });
  const asks = page.getByRole('button', { name: /^Ask AIDA/ });
  const settings = page.getByRole('region', { name: 'AI' });
  await openSettings(page);
  await settings.getByText('Sign in above').waitFor();
  expect(await agent.count()).toBe(0);
  expect(await page.getByLabel('API key').isVisible()).toBe(false);
  expect(await page.getByLabel('AI model').isVisible()).toBe(false);

  platform.account.plan = PLANS.free;
  await page.getByRole('button', { name: 'Sign in' }).click();
  await platform.allow(await vi.waitUntil(() => readOpened(studio.app)));
  await page.getByText('Your plan is Free').waitFor();
  await closeSettings(page);
  expect(await agent.count()).toBe(0);
  await menu.getByRole('button', { name: 'Builds' }).click();
  await page.getByText('Uploading needs the plan').waitFor();
  expect(await asks.count()).toBe(0);

  // The designer comes back with another plan.
  platform.account.plan = PLANS.hobby;
  await openSettings(page);
  await page.getByText('Your plan is Hobby').waitFor();
  await page.getByLabel('API key').waitFor();
  await closeSettings(page);
  await agent.waitFor();
  await menu.getByRole('button', { name: 'Builds' }).click();
  await asks.waitFor();
  await agent.click();
  await page.getByLabel('Your idea').waitFor();

  await openSettings(page);
  await settings.getByRole('switch', { name: 'Use AI' }).click();
  await page.getByLabel('API key').waitFor({ state: 'hidden' });
  await closeSettings(page);
  await agent.waitFor({ state: 'detached' });
  await menu.getByRole('button', { name: 'Code' }).click();
  await page.getByRole('button', { name: 'Run tests' }).waitFor();
  expect(await asks.count()).toBe(0);
  await page.getByRole('button', { name: 'Your projects' }).first().click();
  await studio.list.getByRole('button', { name: 'New game…' }).click();
  await studio.list.getByLabel('Name').waitFor();
  expect(await studio.list.getByText('With AIDA, the AI Design Assistant').count()).toBe(0);
});
