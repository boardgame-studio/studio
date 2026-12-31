import { app, type WebContents } from 'electron';
import type { SettingsStore } from '@boardgame-studio/studio-project';
import { isInBackground } from './background.js';
import type { Keys } from './keys.js';
import type { Account } from './platform/account.js';
import { PlanAi } from './platform/plan-ai.js';
import { answer } from './reply.js';
import { answerSettings } from './settings.js';

/** Answers what the top bar of every page asks: the account, the AI, the settings and the keys. */
export function answerProfile(
  contents: WebContents,
  settings: SettingsStore,
  keys: Keys,
  account: Account,
): void {
  answerSettings(contents, settings, keys);
  contents.once(
    'destroyed',
    account.listen((info) => {
      if (!contents.isDestroyed()) contents.send('account-changed', info);
    }),
  );
  answer(contents, 'read-account', () => account.describe());
  answer(contents, 'refresh-account', async () => {
    await account.signIn.refresh();
    return account.describe();
  });
  answer(contents, 'set-ai', async (wantsAi) => {
    await account.setAi(wantsAi === true);
    return account.describe();
  });
  answer(contents, 'choose-ai', async (source) => {
    await account.chooseAi(source === 'plan' ? 'plan' : 'own');
    return account.describe();
  });
  const planAi = new PlanAi(settings, account.signIn);
  answer(contents, 'read-balance', () => planAi.readBalance());
  answer(contents, 'sign-in', async () => {
    await account.signIn.start();
    // The browser is in front.
    if (!isInBackground) app.focus({ steal: true });
    return account.describe();
  });
  answer(contents, 'cancel-sign-in', () => {
    account.signIn.cancel();
    return null;
  });
  answer(contents, 'sign-out', async () => {
    await account.signIn.signOut();
    return account.describe();
  });
}
