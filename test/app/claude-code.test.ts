import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { createFolder } from '../folder.js';
import { createGame, openGame, startStudio } from './studio.js';

it('goes on in Claude Code, with a copy of the game before', async () => {
  const folder = createGame();
  mkdirSync(path.join(folder, '.bgs'), { recursive: true });
  const guide = path.join(folder, '.bgs/guide.json');
  writeFileSync(guide, '{"step":"rules"}');
  const studio = await startStudio([folder], {}, { hasAi: true });
  const place = createFolder();
  writeFileSync(path.join(studio.home, 'new-games.json'), JSON.stringify({ folder: place }));
  // No terminal opens in a test, and Claude Code can be on the computer of the developer.
  await studio.app.evaluate(({ app, shell }) => {
    const own = globalThis as { opened?: string; claude?: string };
    own.claude = '';
    app.getApplicationNameForProtocol = () => own.claude ?? '';
    shell.openExternal = (url) => {
      own.opened = url;
      return Promise.resolve();
    };
  });
  const page = await openGame(studio, '');
  const steps = page.getByRole('region', { name: 'First version' });
  await steps.waitFor();
  await page.getByRole('button', { name: 'Continue in your own agent' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('does not find Claude Code').waitFor();
  await dialog.getByText('Claude Code for the first time').click();
  await dialog.getByText('claude plugin marketplace add').waitFor();
  const open = dialog.getByRole('button', { name: 'Open Claude Code' });
  expect(await open.isDisabled()).toBe(true);

  // The designer sets it up, and comes back.
  await studio.app.evaluate(() => {
    (globalThis as { claude?: string }).claude = 'Claude Code URL Handler';
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await dialog.getByText('does not find Claude Code').waitFor({ state: 'detached' });
  const request = dialog.getByLabel('What should the agent do?');
  expect(await request.inputValue()).toBe(
    'Continue my game. The next step is: The rules and a bot.',
  );
  await request.fill('Continue my game, & keep it short.');
  await open.click();
  await page.getByText('Claude Code opens in a terminal').waitFor();
  const opened = await vi.waitUntil(() =>
    studio.app.evaluate(() => (globalThis as { opened?: string }).opened),
  );
  const link = new URL(opened);
  expect(link.href).toMatch(/^claude-cli:\/\/open\?/);
  expect(path.basename(link.searchParams.get('cwd') ?? '')).toBe('dice');
  expect(link.searchParams.get('q')).toMatch(/^Continue my game, & keep it short\.\n/);
  const [copy = ''] = readdirSync(path.join(place, 'Copies'));
  expect(copy).toMatch(/^dice \d{4}-/);
  expect(readFileSync(path.join(place, 'Copies', copy, 'game.json'), 'utf8')).toBe(
    readFileSync(path.join(folder, 'game.json'), 'utf8'),
  );

  // Claude Code goes to the next step, and the Studio is there too.
  writeFileSync(guide, '{"step":"table"}');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await steps.getByText('AIDA makes a simple table').waitFor();
});
