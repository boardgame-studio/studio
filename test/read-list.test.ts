import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { readList } from '../src/main/read-list.js';
import { createFolder } from './folder.js';

it('lists games, also broken ones', () => {
  const folder = createFolder();
  const write = (name: string, file: string, content: string) => {
    mkdirSync(path.join(folder, name), { recursive: true });
    writeFileSync(path.join(folder, name, file), content);
  };
  write('broken', 'game.json', '{');
  write('empty', 'game.json', '{}');
  write('other', 'notes.txt', '');
  const [entry] = readList({ folders: [folder] });
  expect(entry?.games.map(({ id }) => id)).toEqual(['broken', 'empty']);
  for (const { problem } of entry?.games ?? []) expect(problem).toContain('game.json');
});
