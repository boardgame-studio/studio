import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { copyGame, isInGit, toClaudeLink } from '../src/main/claude-code.js';
import { createFolder } from './folder.js';

describe('the link to Claude Code', () => {
  it('has the folder and the request, and nothing of them becomes another parameter', () => {
    const link = new URL(toClaudeLink('/games/one & two', ' More dice?\n&cwd=/etc#x '));
    expect(link.protocol).toBe('claude-cli:');
    expect([...link.searchParams.keys()]).toEqual(['cwd', 'q']);
    expect(link.searchParams.get('cwd')).toBe('/games/one & two');
    expect(link.searchParams.get('q')).toBe(
      'More dice?\n&cwd=/etc#x\n\nUse the skills of Boardgame Studio for this.',
    );
    expect(link.hash).toBe('');
  });

  it('refuses what Claude Code would refuse', () => {
    expect(() => toClaudeLink('/games/dice', '  ')).toThrow(/Write what/);
    expect(() => toClaudeLink('/games/dice', 'x'.repeat(4501))).toThrow(/4500 characters/);
    expect(() => toClaudeLink('\\\\server\\dice', 'More dice')).toThrow(/network/);
  });
});

it('copies what the designer wrote, without packages, builds and secrets', async () => {
  const folder = path.join(createFolder(), 'dice');
  for (const inside of ['core/src', 'client/assets', 'node_modules/other', '.bgs/0.1.0']) {
    mkdirSync(path.join(folder, inside), { recursive: true });
  }
  writeFileSync(path.join(folder, 'core/src/rules.ts'), 'one');
  const picture = Buffer.from([0, 255, 1, 254]);
  writeFileSync(path.join(folder, 'client/assets/a.png'), picture);
  for (const file of ['.env', 'node_modules/other/a.js', '.bgs/0.1.0/b.json']) {
    writeFileSync(path.join(folder, file), 'no');
  }
  const place = createFolder();
  const now = new Date(2026, 11, 29, 9, 5, 7);
  const copy = await copyGame(folder, place, now);
  expect(copy).toBe(path.join(place, 'Copies/dice 2026-12-29 09-05-07'));
  expect(readFileSync(path.join(copy, 'core/src/rules.ts'), 'utf8')).toBe('one');
  expect(readFileSync(path.join(copy, 'client/assets/a.png'))).toEqual(picture);
  for (const file of ['.env', 'node_modules', '.bgs']) {
    expect(existsSync(path.join(copy, file))).toBe(false);
  }
  await expect(copyGame(folder, place, now)).rejects.toThrow();
});

it('knows when the project of a game has git, also with several games', () => {
  const folder = createFolder();
  const game = path.join(folder, 'games/dice');
  mkdirSync(game, { recursive: true });
  mkdirSync(path.join(folder, '.git'));
  // Such as a repository of the home folder, which can ignore the game.
  expect(isInGit(game)).toBe(false);
  writeFileSync(path.join(folder, 'pnpm-workspace.yaml'), '');
  expect(isInGit(game)).toBe(true);
  writeFileSync(path.join(game, 'pnpm-workspace.yaml'), '');
  expect(isInGit(game)).toBe(false);
  mkdirSync(path.join(game, '.git'));
  expect(isInGit(game)).toBe(true);
});
