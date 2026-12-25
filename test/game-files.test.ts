import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GameFiles } from '../src/main/game-files.js';
import { Conflict } from '../src/main/reply.js';
import { isText as isTextInEditor } from '../src/pages/game/code/game-file.js';
import { isText } from '../src/main/game-files.js';
import { createFolder } from './folder.js';

function createFiles() {
  const folder = createFolder();
  mkdirSync(path.join(folder, 'core'));
  mkdirSync(path.join(folder, 'node_modules'));
  writeFileSync(path.join(folder, 'game.json'), '{}');
  writeFileSync(path.join(folder, 'core/rules.ts'), 'one');
  writeFileSync(path.join(folder, 'node_modules/other.ts'), 'other');
  return new GameFiles(folder);
}

describe('the files of a game', () => {
  it('lists what the designer wrote', async () => {
    const files = await createFiles().list();
    expect(files.map(({ path: file }) => file)).toEqual(['core/rules.ts', 'game.json']);
  });

  it('writes only over what the editor has read', async () => {
    const files = createFiles();
    const { hash } = await files.read('core/rules.ts');
    const next = await files.write('core/rules.ts', 'two', hash);
    await expect(files.write('core/rules.ts', 'three', hash)).rejects.toThrow(Conflict);
    await expect(files.write('core/rules.ts', 'three', null)).rejects.toThrow(Conflict);
    expect(await files.read('core/rules.ts')).toEqual({ text: 'two', hash: next });
    await files.write('client/new/table.ts', 'new', null);
    await expect(files.copy('game.json', 'core/rules.ts')).rejects.toThrow('already');
    expect(readFileSync(path.join(files.folder, 'client/new/table.ts'), 'utf8')).toBe('new');
  });

  it('never leaves the folder', async () => {
    const files = createFiles();
    const outside = createFolder();
    writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    symlinkSync(outside, path.join(files.folder, 'link'));
    const wrong = [
      '../secret.txt',
      'core/../../secret.txt',
      '/etc/hosts',
      '',
      'core//rules.ts',
      'core\\..\\..\\secret.txt',
      '.git/hooks/pre-commit',
      'NODE_MODULES/other.ts',
      'link/secret.txt',
      'link/new.txt',
    ];
    for (const file of wrong) {
      await expect(files.read(file), file).rejects.toThrow(/of the game/);
      await expect(files.write(file, 'x', null), file).rejects.toThrow(/of the game/);
    }
    expect((await files.list()).map(({ path: file }) => file)).not.toContain('link/secret.txt');
  });

  it('agrees with the editor on what a text is', () => {
    for (const file of ['a.ts', 'a.png', 'LICENSE', '.gitignore', 'x/b.wgsl', 'model.glb', 'a']) {
      for (const size of [10, 2 * 1024 * 1024]) {
        expect(isTextInEditor({ path: file, size }), file).toBe(isText({ path: file, size }));
      }
    }
  });
});
