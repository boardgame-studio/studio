import { shell, type WebContents } from 'electron';
import { Problem, type SettingsStore } from '@boardgame-studio/studio-project';
import { KEY_NAMES, localSettingsSchema, type KeyName } from '@boardgame-studio/studio-protocol';
import type { SettingsAnswer } from '../shared/bridge.js';
import type { Keys } from './keys.js';

/**
 * Answers what the page around a game asks: the settings, which `bgs` reads too, the keys, and
 * opening a website. No answer contains a key.
 */
export function answerSettings(contents: WebContents, store: SettingsStore, keys: Keys): void {
  const handle = (channel: string, action: (...values: unknown[]) => void | Promise<void>) => {
    contents.ipc.handle(channel, async (event, ...values: unknown[]): Promise<SettingsAnswer> => {
      // The page of a game has no bridge. This holds also if it ever got one.
      if (event.senderFrame !== contents.mainFrame) return { ok: false, problem: 'Not allowed.' };
      try {
        await action(...values);
        return { ok: true, info: keys.describe() };
      } catch (error) {
        if (!(error instanceof Problem)) console.error(error);
        return { ok: false, problem: error instanceof Error ? error.message : String(error) };
      }
    });
  };
  handle('read-settings', () => undefined);
  handle('change-settings', (change) => {
    const parsed = localSettingsSchema.partial().safeParse(change);
    if (!parsed.success) throw new Problem('These settings are not possible.');
    store.change(
      Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined)),
    );
  });
  handle('set-key', (name, key) =>
    keys.store(readKeyName(name), typeof key === 'string' ? key : ''),
  );
  handle('move-key', (name) => keys.move(readKeyName(name)));
  handle('remove-key', (name) => {
    keys.remove(readKeyName(name));
  });
  contents.ipc.handle('open-website', async (event, url: unknown) => {
    if (event.senderFrame !== contents.mainFrame || typeof url !== 'string') return;
    if (URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) {
      await shell.openExternal(url);
    }
  });
}

function readKeyName(name: unknown): KeyName {
  const found = KEY_NAMES.find((known) => known === name);
  if (found === undefined) throw new Problem('There is no such key.');
  return found;
}
