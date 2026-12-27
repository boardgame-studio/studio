import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { SoundFile } from '../src/main/sound-file.js';
import { createFolder } from './folder.js';

it('keeps the volumes, and refuses others', async () => {
  const home = createFolder();
  const sound = new SoundFile(home);
  expect(await sound.read()).toBeNull();
  await sound.write({ isOn: false, effects: 0.5, music: 0, more: 'text' });
  expect(await new SoundFile(home).read()).toEqual({ isOn: false, effects: 0.5, music: 0 });
  await expect(sound.write({ isOn: true, effects: 2, music: 0 })).rejects.toThrow(/not possible/);
  await expect(sound.write(null)).rejects.toThrow(/not possible/);
  const file = path.join(home, 'sound.json');
  expect(readFileSync(file, 'utf8')).toBe('{"isOn":false,"effects":0.5,"music":0}\n');
  writeFileSync(file, '{');
  expect(await sound.read()).toBeNull();
});
