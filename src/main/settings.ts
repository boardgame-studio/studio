import { shell, type WebContents } from 'electron';
import {
  describeSettings,
  Problem,
  removeKey,
  SettingsStore,
  storeKey,
} from '@boardgame-studio/studio-project';
import { KEY_NAMES, localSettingsSchema, type KeyName } from '@boardgame-studio/studio-protocol';
import type { SettingsAnswer } from '../shared/bridge.js';

/**
 * Answers what every page of the app can ask: the settings and the keys, which `bgs` reads too, and
 * opening a website. A key goes into the store, and no answer contains one.
 */
export function answerSettings(contents: WebContents): void {
  const store = new SettingsStore();
  const handle = (channel: string, action: (...values: unknown[]) => void) => {
    contents.ipc.handle(channel, (event, ...values: unknown[]): SettingsAnswer => {
      // The page of a game has no bridge. This holds also if it ever got one.
      if (event.senderFrame !== contents.mainFrame) return { ok: false, problem: 'Not allowed.' };
      try {
        action(...values);
        return { ok: true, info: describeSettings(store) };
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
  handle('set-key', (name, key) => {
    storeKey(store, readKeyName(name), typeof key === 'string' ? key : '');
  });
  handle('remove-key', (name) => {
    removeKey(store, readKeyName(name));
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
