import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { createGame, getGameFrame, problem, startStudio, waitForGame } from './studio.js';

/** A new game whose page says how loud it is, and whether its sound runs. */
function createLoudGame(): string {
  const folder = createGame();
  const file = path.join(folder, 'client/dom/src/index.ts');
  const text = readFileSync(file, 'utf8');
  const place = '    const remove = session';
  if (!text.includes(place)) throw new Error('The client of a new game has changed.');
  writeFileSync(
    file,
    text.replace(
      place,
      `    const context = new AudioContext();
    const tell = () => {
      document.body.dataset.sound = \`\${context.state} \${host.sound.volumes.effects}\`;
    };
    window.addEventListener('pointerdown', () => void context.resume().then(tell));
    host.sound.onChange(tell);
    tell();
${place}`,
    ),
  );
  return folder;
}

it('lets a game play sound, and remembers the volumes for all games', async () => {
  const studio = await startStudio([createLoudGame(), createLoudGame()]);
  const { app, list } = studio;
  const open = async () => {
    // The game that runs already has the button "Continue".
    const page = await waitForGame(app, async () => {
      await list
        .getByRole('button', { name: /^Open / })
        .first()
        .click();
      if (problem !== null) await list.getByRole('button', { name: 'Trust and open' }).click();
    });
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start the playtest' }).click();
    const sound = () => game.locator('body').getAttribute('data-sound');
    return { page, game, sound };
  };
  const first = await open();
  await first.game.getByRole('button', { name: /roll/i }).click();
  await vi.waitFor(async () => {
    expect(await first.sound()).toBe('running 0.8');
  });
  await first.page.getByRole('button', { name: 'Turn the sound off' }).click();
  await vi.waitFor(async () => {
    expect(await first.sound()).toBe('running 0');
  });
  await first.page.getByRole('button', { name: 'Your projects' }).click();

  const second = await open();
  await second.page.getByRole('button', { name: 'Turn the sound on' }).waitFor();
  expect(await second.sound()).toMatch(/ 0$/);
});
