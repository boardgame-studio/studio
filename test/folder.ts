import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

/** Creates a folder that disappears after the test. */
export function createFolder(parent = tmpdir()): string {
  const folder = realpathSync(mkdtempSync(path.join(parent, 'studio-')));
  onTestFinished(() => {
    // A program that has just stopped can still write a file there.
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return folder;
}
