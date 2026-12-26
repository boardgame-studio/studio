import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SettingsStore } from '@boardgame-studio/studio-project';
import { type Encryption, Keys } from '../src/main/keys.js';
import { createFolder } from './folder.js';

const KEY = 'bgs_upload_test123';

/** Turns the text around, so that a test sees that nothing is stored as it is. */
const turn = (text: string) => Buffer.from(text).reverse().toString();
const works: Encryption = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (text) => Promise.resolve(Buffer.from(turn(text))),
  decrypt: (bytes) => Promise.resolve(turn(bytes.toString())),
};

function createKeys(encryption: Partial<Encryption> = {}, environment = {}) {
  const home = createFolder();
  const settings = new SettingsStore(home, environment);
  const keys = new Keys(home, settings, { ...works, ...encryption });
  return {
    home,
    settings,
    keys,
    file: path.join(home, 'keys.json'),
    plain: path.join(home, '.env'),
  };
}

describe('the keys of the designer', () => {
  it('are encrypted, and never in what a page may know', async () => {
    const { keys, file, plain } = createKeys();
    expect(keys.describe().keys).toEqual({ platform: 'none', anthropic: 'none' });
    expect(await keys.read('platform')).toBeNull();
    await keys.store('platform', ` BGS_UPLOAD_KEY=${KEY}\n`);
    expect(await keys.read('platform')).toBe(KEY);
    expect(keys.describe()).toMatchObject({ keys: { platform: 'app' }, otherKeys: [] });
    expect(JSON.stringify(keys.describe())).not.toContain(KEY);
    expect(existsSync(plain)).toBe(false);
    const stored = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
    expect(Buffer.from(stored.platform ?? '', 'base64').toString()).toBe(turn(KEY));
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);

    await expect(keys.store('platform', 'sk-other')).rejects.toThrow('not an upload key');
    expect(await keys.read('platform')).toBe(KEY);
    keys.remove('platform');
    expect(keys.describe().keys.platform).toBe('none');
  });

  it('can move out of the plain file, and win over it', async () => {
    const { keys, settings, plain } = createKeys();
    settings.setKey('BGS_UPLOAD_KEY', KEY);
    settings.setKey('ANTHROPIC_API_KEY', 'sk-test');
    expect(keys.describe().keys).toEqual({ platform: 'file', anthropic: 'file' });
    expect(await keys.read('platform')).toBe(KEY);
    await keys.move('platform');
    expect(keys.describe().keys).toEqual({ platform: 'app', anthropic: 'file' });
    expect(await keys.read('platform')).toBe(KEY);
    expect(readFileSync(plain, 'utf8')).not.toContain(KEY);
    expect(readFileSync(plain, 'utf8')).toContain('sk-test');

    // The one for the terminal stays when the designer pastes another one here.
    await keys.store('anthropic', 'sk-app');
    expect(await keys.read('anthropic')).toBe('sk-app');
    expect(keys.describe().otherKeys).toEqual(['anthropic']);
    keys.remove('anthropic');
    expect(await keys.read('anthropic')).toBe('sk-test');
  });

  it('go to the plain file where the system keeps no password', async () => {
    const { keys, file } = createKeys({ isAvailable: () => Promise.resolve(false) });
    await keys.store('platform', KEY);
    expect(keys.describe().keys.platform).toBe('file');
    expect(existsSync(file)).toBe(false);
    await expect(keys.move('platform')).rejects.toThrow('stays in the file');
    expect(await keys.read('platform')).toBe(KEY);
  });

  it('leave everything as it was when the system refuses its password', async () => {
    const refuses = () => Promise.reject(new Error('denied'));
    const { keys, settings } = createKeys({ encrypt: refuses });
    settings.setKey('BGS_UPLOAD_KEY', KEY);
    await expect(keys.move('platform')).rejects.toThrow('Nothing changed');
    expect(await keys.read('platform')).toBe(KEY);
    const other = createKeys({ decrypt: refuses });
    await other.keys.store('platform', KEY);
    await expect(other.keys.read('platform')).rejects.toThrow('did not give the password');
    writeFileSync(other.file, '{ "platform": ');
    expect(other.keys.describe().keys.platform).toBe('none');
  });

  it('come from the environment first', async () => {
    const { keys } = createKeys({}, { BGS_UPLOAD_KEY: 'bgs_upload_env' });
    await keys.store('platform', KEY);
    expect(keys.describe().keys.platform).toBe('environment');
    expect(await keys.read('platform')).toBe('bgs_upload_env');
  });
});
