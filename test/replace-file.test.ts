import {
  chmodSync,
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRAFT, replaceFile } from '../src/main/replace-file.js';
import { createFolder } from './folder.js';

describe('replacing a file', () => {
  it('keeps the permissions and links, and leaves nothing else', async () => {
    const folder = createFolder();
    const file = path.join(folder, 'run.sh');
    const link = path.join(folder, 'link.sh');
    writeFileSync(file, 'old');
    chmodSync(file, 0o755);
    symlinkSync(file, link);
    await replaceFile(link, 'new');
    expect(readFileSync(file, 'utf8')).toBe('new');
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o755);
    expect(readdirSync(folder).sort()).toEqual(['link.sh', 'run.sh']);
  });

  it('removes its draft when it fails', async () => {
    const folder = createFolder();
    // A file cannot take the place of a folder.
    await expect(replaceFile(folder, 'new')).rejects.toThrow();
    expect(readdirSync(path.dirname(folder)).filter((name) => DRAFT.test(name))).toEqual([]);
  });
});
