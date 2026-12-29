import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '@boardgame-studio/studio-project';
import { Keys } from '../src/main/keys.js';
import { createUpload } from '../src/main/upload.js';
import { startFakePlatform } from './fake-platform.js';
import { createFolder } from './folder.js';

const RESULT = { kind: 'upload-result', version: '0.1.0', name: 'one' } as const;

async function createGame({
  isSilent = false,
  key = 'bgs_upload_test',
  token = null as string | null,
} = {}) {
  const { sent, url } = await startFakePlatform({ isSilent });
  const folder = createFolder();
  const results = path.join(folder, '.bgs/0.1.0/simulations');
  mkdirSync(results, { recursive: true });
  const settings = new SettingsStore(createFolder(), {
    BGS_PLATFORM_URL: url,
    BGS_UPLOAD_KEY: key,
  });
  const signIn = { token: () => Promise.resolve(token) };
  const never = () => Promise.reject(new Error('not needed'));
  const keys = new Keys(createFolder(), settings, {
    isAvailable: () => Promise.resolve(false),
    encrypt: never,
    decrypt: never,
  });
  return { folder, results, sent, url, upload: createUpload(folder, settings, keys, signIn) };
}

describe('an upload', () => {
  it('sends a result, and says where it is', async () => {
    const { results, sent, url, upload } = await createGame();
    writeFileSync(path.join(results, 'one.json'), '{ "matches": [] }');
    expect(await upload(RESULT, new AbortController().signal)).toEqual({
      page: `${url}/ana/dice`,
      text: 'Uploaded.',
    });
    expect(sent).toEqual([
      { url: '/api/uploads/simulations', key: 'Bearer bgs_upload_test', body: { matches: [] } },
    ]);
  });

  it('uses the sign-in when there is one', async () => {
    const { results, sent, upload } = await createGame({ token: 'access' });
    writeFileSync(path.join(results, 'one.json'), '{}');
    await upload(RESULT, new AbortController().signal);
    expect(sent).toMatchObject([{ key: 'Bearer access' }]);
  });

  it('sends nothing without a key, or that is not of the game', async () => {
    const { signal } = new AbortController();
    const without = await createGame({ key: '' });
    await expect(without.upload(RESULT, signal)).rejects.toThrow('Sign in to the platform first');
    const { results, sent, upload } = await createGame();
    await expect(upload(RESULT, signal)).rejects.toThrow('no longer there');
    const other = path.join(createFolder(), 'private.json');
    writeFileSync(other, '{ "private": true }');
    symlinkSync(other, path.join(results, 'one.json'));
    await expect(upload(RESULT, signal)).rejects.toThrow('link');
    await expect(upload({ kind: 'upload-build', version: '0.1.0' }, signal)).rejects.toThrow(
      'lacks the file manifest.json',
    );
    expect([...sent, ...without.sent]).toEqual([]);
  });

  it('can be cancelled', async () => {
    const { results, sent, upload } = await createGame({ isSilent: true });
    writeFileSync(path.join(results, 'one.json'), '{}');
    const stop = new AbortController();
    const uploading = upload(RESULT, stop.signal);
    const ended = expect(uploading).rejects.toThrow('cancelled');
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    stop.abort();
    await ended;
  });
});
