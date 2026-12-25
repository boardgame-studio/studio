import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTRACT_VERSION, writeServedGame } from '@boardgame-studio/studio-protocol';
import { choosePort, serveGame } from '../src/main/serve-game.js';
import { createFolder } from './folder.js';

const GAME = { platformVersion: '1.0.0', origin: 'http://localhost:1', id: 'x', name: 'X' };

/** A game with a `bgs` that runs this code. */
function createGame(code: string): string {
  const folder = createFolder();
  const cli = path.join(folder, 'node_modules/@boardgame-studio/studio-cli');
  mkdirSync(cli, { recursive: true });
  writeFileSync(
    path.join(cli, 'package.json'),
    JSON.stringify({ version: '1.0.0', type: 'module', bin: { bgs: './main.js' } }),
  );
  writeFileSync(path.join(cli, 'main.js'), code);
  return folder;
}

const ready = `console.log(${JSON.stringify(writeServedGame(GAME))});`;

describe('the bgs of a game', () => {
  it('runs until the Studio lets it go', async () => {
    const folder = createGame(
      `console.log('A line of another tool'); ${ready} process.stdin.resume();`,
    );
    const game = await serveGame(folder, 0);
    expect(game).toMatchObject({ ...GAME, folder });
    await game.stop();
    await expect(game.ended).resolves.toBe('A line of another tool');
  });

  it('is ended when it does not stop by itself', async () => {
    const game = await serveGame(createGame(`${ready} setInterval(() => {}, 1000);`), 0);
    await game.stop();
    await game.ended;
  });

  it('says what it said last when it ends too early', async () => {
    const failing = createGame(`console.error('There is no game.json.'); process.exitCode = 1;`);
    await expect(serveGame(failing, 0)).rejects.toThrow('There is no game.json.');
    const game = await serveGame(
      createGame(`${ready} setTimeout(() => { throw new Error('Broken'); }, 50);`),
      0,
    );
    await expect(game.ended).resolves.toContain('Broken');
  });

  it('explains which side is too old', async () => {
    const old = createGame(`console.error('Unknown command: bgs serve'); process.exitCode = 1;`);
    await expect(serveGame(old, 0)).rejects.toThrow('older core');
    const newer = createGame(
      `console.log('{"source":"bgs serve","contract":${CONTRACT_VERSION + 1}}'); process.stdin.resume();`,
    );
    await expect(serveGame(newer, 0)).rejects.toThrow('Update the Studio.');
    await expect(serveGame(createFolder(), 0)).rejects.toThrow('pnpm install');
  });

  it('gets the same port each time', () => {
    expect(choosePort('/games/hearts')).toBe(choosePort('/games/hearts'));
    expect(choosePort('/games/hearts')).not.toBe(choosePort('/games/oware'));
    expect(choosePort('/игре/табланет')).toBeGreaterThanOrEqual(40_000);
  });
});
