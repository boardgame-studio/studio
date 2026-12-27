import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { createGame, getGameFrame, problem, startStudio, waitForGame } from './studio.js';

it('keeps the bar above a match at one row, at every width of the window', async () => {
  const folder = createGame();
  const rules = path.join(folder, 'core/src/rules/index.ts');
  const text = readFileSync(rules, 'utf8');
  // Six players do not fit in a small window.
  writeFileSync(rules, text.replace('players: { min: 2, max: 6 }', 'players: { min: 6, max: 6 }'));
  const { app, list } = await startStudio([folder]);
  const page = await waitForGame(app, async () => {
    await list.getByRole('button', { name: /^Open / }).click();
    if (problem !== null) await list.getByRole('button', { name: 'Trust and open' }).click();
  });
  await getGameFrame(page);
  await page.getByRole('button', { name: 'Start the playtest' }).click();
  const bar = page.getByRole('banner');
  await bar.getByText('Your turn').first().waitFor();
  // The last one is the smallest that the window can have. This sets the size of the page, as some
  // window managers put the window back at once.
  for (const width of [1360, 1000, 800, 640]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
    const { height = 0 } = (await bar.boundingBox()) ?? {};
    expect(height).toBe(60);
    expect(await bar.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
  }
  await bar.getByRole('button', { name: 'Player 1 Your turn and 5 other players' }).click();
  const others = page.getByRole('list', { name: 'Other players' }).getByRole('listitem');
  expect(await others.count()).toBe(5);
});
