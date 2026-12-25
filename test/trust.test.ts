import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { TrustedFolders } from '../src/main/trust.js';
import { createFolder } from './folder.js';

it('remembers trusted folders, and trusts nothing when the file is damaged', () => {
  const home = createFolder();
  const trusted = new TrustedFolders(home);
  expect(trusted.has('/games/hearts')).toBe(false);
  trusted.add('/games/hearts');
  trusted.add('/games/hearts');
  expect(new TrustedFolders(home).has('/games/hearts')).toBe(true);
  // The folder above, or one inside, was not asked about.
  expect(trusted.has('/games')).toBe(false);
  expect(trusted.has('/games/hearts/client')).toBe(false);
  writeFileSync(path.join(home, 'trusted-folders.json'), '{ "a": ');
  expect(trusted.has('/games/hearts')).toBe(false);
});
