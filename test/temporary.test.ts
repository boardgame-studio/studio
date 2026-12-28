import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { createTemporary, removeLeftovers, removeTemporary } from '../src/main/temporary.js';

it('removes the folders of runs that have ended, and no others', async () => {
  const { pid } = spawnSync(process.execPath, ['-e', '0']);
  const old = path.join(tmpdir(), `boardgame-studio-copy-${pid}-abcdef`);
  mkdirSync(old);
  writeFileSync(path.join(old, 'rules.ts'), 'old');
  const own = await createTemporary('home');
  onTestFinished(() => removeTemporary(own));
  await removeLeftovers();
  expect(existsSync(old)).toBe(false);
  expect(existsSync(own)).toBe(true);
  await removeTemporary(own);
  expect(existsSync(own)).toBe(false);
});
