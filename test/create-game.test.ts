import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createGame, GamesPlace } from '../src/main/create-game.js';
import { toFolderName } from '../src/shared/new-game.js';
import { createFolder } from './folder.js';

const readName = (folder: string) =>
  (JSON.parse(readFileSync(path.join(folder, 'game.json'), 'utf8')) as { readonly name: string })
    .name;

describe('createGame', () => {
  it('makes a game in a new folder with its name', async () => {
    const place = path.join(createFolder(), 'not there yet');
    const folder = await createGame(place, '  The "Last" $1 Café ');
    expect(folder).toBe(path.join(place, 'the-last-1-cafe'));
    expect(readName(folder)).toBe('The "Last" $1 Café');
    expect(readdirSync(folder)).toContain('core');
  });

  it('takes a name in another script, or one that looks like an option', async () => {
    const place = createFolder();
    expect(readName(await createGame(place, 'Не љути се човече'))).toBe('Не љути се човече');
    expect(readName(await createGame(place, '--git'))).toBe('--git');
  });

  it('never writes into a folder that exists', async () => {
    const place = createFolder();
    mkdirSync(path.join(place, 'dice'));
    await expect(createGame(place, 'Dice')).rejects.toThrow(/exists already/);
    expect(readdirSync(path.join(place, 'dice'))).toEqual([]);
    await expect(createGame(place, ' ')).rejects.toThrow(/a name/);
    await expect(createGame(place, 'x'.repeat(81))).rejects.toThrow(/80 characters/);
  });
});

it('never leaves the place of new games', () => {
  expect(toFolderName('../../Secret')).toBe('secret');
  expect(toFolderName('7 Wonders')).toBe('wonders');
  expect(toFolderName('💀')).toBe('new-game');
});

it('remembers where new games go, as long as that is there', async () => {
  const home = createFolder();
  const usual = path.join(homedir(), 'Boardgame Studio');
  expect(new GamesPlace(home).folder).toBe(usual);
  const chosen = createFolder();
  await new GamesPlace(home).choose(chosen);
  expect(new GamesPlace(home).folder).toBe(chosen);
  writeFileSync(path.join(home, 'new-games.json'), '{"folder":"/not/there"}');
  expect(new GamesPlace(home).folder).toBe(usual);
});
