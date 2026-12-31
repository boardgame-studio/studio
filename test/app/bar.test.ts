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
  // A window manager can have made the window narrow, where the players are folded.
  await page.setViewportSize({ width: 1360, height: 700 });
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
  const all = page.getByRole('list', { name: 'All players' });
  expect(await all.getByRole('listitem').count()).toBe(6);
  // A click on a player shows the game as they see it.
  const third = all.getByRole('button').nth(2);
  await third.click();
  await expect.poll(() => third.getAttribute('aria-pressed')).toBe('true');
});

it('gives a match the full screen, with the bar behind a tongue', async () => {
  const { app, list } = await startStudio([createGame()]);
  const page = await waitForGame(app, async () => {
    await list.getByRole('button', { name: /^Open / }).click();
    if (problem !== null) await list.getByRole('button', { name: 'Trust and open' }).click();
  });
  await getGameFrame(page);
  await page.setViewportSize({ width: 1360, height: 700 });
  await page.getByRole('button', { name: 'Start the playtest' }).click();
  const bar = page.getByRole('banner');
  const heightOfGame = async () => (await page.locator('.game-space').boundingBox())?.height ?? 0;
  const before = await heightOfGame();
  await bar.getByRole('button', { name: 'Full screen' }).click();
  // The page has the right to it, so this is not only the window.
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await bar.waitFor({ state: 'hidden' });
  expect(await heightOfGame()).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Show the bar' }).click();
  await bar.getByRole('button', { name: 'Leave full screen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await bar.waitFor();
  await expect.poll(heightOfGame).toBe(before);
});
