import { SettingsView, type SettingsApi } from '@boardgame-studio/studio-pages';
import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import type { SettingsAnswer } from '../../shared/bridge.js';
import { Store, useStore } from '../ui/store.js';
import { AccountCard } from './account-card.js';
import { useHasAi } from './account.js';
import { AiCard } from './ai-card.js';
import { profile } from './bridge.js';

/** A key for Anthropic is stored. It can be removed, also without AI. */
const hasAiKey = new Store(false);

/** Reads an answer of the main process. Throws its problem. */
async function read(answer: Promise<SettingsAnswer>) {
  const result = await answer;
  if (!result.ok) throw new Error(result.problem);
  const { anthropic } = result.info.keys;
  hasAiKey.set(anthropic === 'app' || anthropic === 'file');
  return result.info;
}

const api: SettingsApi = {
  read: () => read(profile.readSettings()),
  change: (change) => read(profile.changeSettings(change)),
  setKey: async (name, key) => {
    await read(profile.setKey(name, key));
  },
  removeKey: async (name) => {
    await read(profile.removeKey(name));
  },
  moveKey: async (name) => {
    await read(profile.moveKey(name));
  },
};

/** Whether the settings are open. Each page can open them. */
export const isSettingsOpen = new Store(false);
export const openSettings = () => {
  isSettingsOpen.set(true);
};

/** The settings of the designer, for all games, in a window above the page. */
export function SettingsDialog() {
  const isOpen = useStore(isSettingsOpen);
  const canAsk = useHasAi();
  const hasKey = useStore(hasAiKey);
  return (
    <Dialog title="Settings" hasToolLook open={isOpen} onOpenChange={isSettingsOpen.set}>
      <div className={canAsk ? '' : `no-ai ${hasKey ? '' : 'no-ai-key'}`}>
        <SettingsView api={api} inApp openWebsite={(url) => void profile.openWebsite(url)}>
          <AccountCard />
          <AiCard />
        </SettingsView>
      </div>
    </Dialog>
  );
}
